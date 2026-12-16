from __future__ import annotations

import asyncio
import logging
import os
from datetime import date, timedelta

from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
)
from dotenv import load_dotenv

import db

load_dotenv()

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
ADMIN_CHAT_ID = int(os.getenv("ADMIN_CHAT_ID", "0") or 0)
BUSINESS_NAME = os.getenv("BUSINESS_NAME", "BookFlow Studio").strip()

SERVICES = [
    "Чоловіча стрижка — 600 грн",
    "Стрижка + Борода — 950 грн",
    "Оформлення бороди — 450 грн",
    "Консультація / Огляд — 350 грн",
]

ALL_SLOTS = ["10:00", "11:30", "13:00", "15:00", "17:00", "19:00"]

STATUS_LABELS = {
    "pending": "Очікує підтвердження",
    "confirmed": "Підтверджено",
    "cancelled": "Скасовано",
}

router = Router()


class BookingFlow(StatesGroup):
    choosing_service = State()
    choosing_date = State()
    choosing_time = State()
    entering_name = State()
    entering_phone = State()


def main_menu_keyboard(is_admin: bool = False) -> ReplyKeyboardMarkup:
    rows = [
        [KeyboardButton(text="Записатися онлайн")],
        [KeyboardButton(text="Мої записи"), KeyboardButton(text="Контакти")],
    ]
    if is_admin:
        rows.append([KeyboardButton(text="Статистика (адмін)")])
    return ReplyKeyboardMarkup(keyboard=rows, resize_keyboard=True)


def services_keyboard() -> InlineKeyboardMarkup:
    buttons = [
        [InlineKeyboardButton(text=title, callback_data=f"srv:{idx}")]
        for idx, title in enumerate(SERVICES)
    ]
    return InlineKeyboardMarkup(inline_keyboard=buttons)


def dates_keyboard() -> InlineKeyboardMarkup:
    today = date.today()
    buttons = []
    for offset in range(5):
        day = today + timedelta(days=offset)
        iso = day.isoformat()
        label = "Сьогодні" if offset == 0 else ("Завтра" if offset == 1 else day.strftime("%d.%m"))
        buttons.append(
            [InlineKeyboardButton(text=f"{label} ({day.strftime('%d.%m')})", callback_data=f"date:{iso}")]
        )
    buttons.append([InlineKeyboardButton(text="Назад до послуг", callback_data="back:services")])
    return InlineKeyboardMarkup(inline_keyboard=buttons)


def times_keyboard(booking_date: str) -> InlineKeyboardMarkup | None:
    taken = db.get_taken_slots(booking_date)
    free_slots = [slot for slot in ALL_SLOTS if slot not in taken]
    if not free_slots:
        return None

    rows = []
    for i in range(0, len(free_slots), 3):
        chunk = free_slots[i : i + 3]
        rows.append(
            [InlineKeyboardButton(text=slot, callback_data=f"time:{slot}") for slot in chunk]
        )
    rows.append([InlineKeyboardButton(text="Обрати іншу дату", callback_data="back:dates")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def admin_action_keyboard(booking_id: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="Підтвердити", callback_data=f"adm:confirm:{booking_id}"),
                InlineKeyboardButton(text="Скасувати", callback_data=f"adm:cancel:{booking_id}"),
            ]
        ]
    )


@router.message(CommandStart())
async def cmd_start(message: Message, state: FSMContext) -> None:
    await state.clear()
    is_admin = message.from_user is not None and message.from_user.id == ADMIN_CHAT_ID
    await message.answer(
        f"Вітаємо в {BUSINESS_NAME}.\n"
        "Тут можна записатися на зручний час без дзвінків і очікування.\n\n"
        "Оберіть дію в меню нижче:",
        reply_markup=main_menu_keyboard(is_admin=is_admin),
    )


@router.message(F.text == "Записатися онлайн")
async def start_booking(message: Message, state: FSMContext) -> None:
    await state.set_state(BookingFlow.choosing_service)
    await message.answer("Крок 1/5. Оберіть послугу:", reply_markup=services_keyboard())


@router.callback_query(F.data == "back:services")
async def back_to_services(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(BookingFlow.choosing_service)
    await callback.message.edit_text("Крок 1/5. Оберіть послугу:", reply_markup=services_keyboard())
    await callback.answer()


@router.callback_query(BookingFlow.choosing_service, F.data.startswith("srv:"))
async def pick_service(callback: CallbackQuery, state: FSMContext) -> None:
    idx = int(callback.data.split(":", 1)[1])
    service = SERVICES[idx]
    await state.update_data(service=service)
    await state.set_state(BookingFlow.choosing_date)
    await callback.message.edit_text(
        f"Обрано: {service}\n\nКрок 2/5. Оберіть дату:",
        reply_markup=dates_keyboard(),
    )
    await callback.answer()


@router.callback_query(F.data == "back:dates")
async def back_to_dates(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(BookingFlow.choosing_date)
    await callback.message.edit_text("Крок 2/5. Оберіть дату:", reply_markup=dates_keyboard())
    await callback.answer()


@router.callback_query(BookingFlow.choosing_date, F.data.startswith("date:"))
async def pick_date(callback: CallbackQuery, state: FSMContext) -> None:
    booking_date = callback.data.split(":", 1)[1]
    kb = times_keyboard(booking_date)
    if kb is None:
        await callback.answer("На цю дату всі слоти вже зайняті. Оберіть інший день.", show_alert=True)
        return

    await state.update_data(booking_date=booking_date)
    await state.set_state(BookingFlow.choosing_time)
    await callback.message.edit_text(
        f"Дата: {booking_date}\n\nКрок 3/5. Оберіть вільний час:",
        reply_markup=kb,
    )
    await callback.answer()


@router.callback_query(BookingFlow.choosing_time, F.data.startswith("time:"))
async def pick_time(callback: CallbackQuery, state: FSMContext) -> None:
    booking_time = callback.data.split(":", 1)[1]
    await state.update_data(booking_time=booking_time)
    await state.set_state(BookingFlow.entering_name)
    await callback.message.edit_text(f"Час зафіксовано: {booking_time}")
    await callback.message.answer(
        "Крок 4/5. Напишіть ваше ім'я:",
        reply_markup=ReplyKeyboardRemove(),
    )
    await callback.answer()


@router.message(BookingFlow.entering_name, F.text)
async def enter_name(message: Message, state: FSMContext) -> None:
    name = message.text.strip()
    if len(name) < 2:
        await message.answer("Ім'я занадто коротке. Введіть ще раз:")
        return

    await state.update_data(client_name=name)
    await state.set_state(BookingFlow.entering_phone)
    phone_kb = ReplyKeyboardMarkup(
        keyboard=[[KeyboardButton(text="Надіслати мій номер", request_contact=True)]],
        resize_keyboard=True,
        one_time_keyboard=True,
    )
    await message.answer(
        "Крок 5/5. Натисніть кнопку нижче або введіть номер телефону вручну:",
        reply_markup=phone_kb,
    )


@router.message(BookingFlow.entering_phone)
async def enter_phone(message: Message, state: FSMContext, bot: Bot) -> None:
    if message.contact:
        phone = message.contact.phone_number
    elif message.text:
        phone = message.text.strip()
    else:
        await message.answer("Надішліть номер телефону текстом або кнопкою.")
        return

    if len(phone) < 6:
        await message.answer("Некоректний номер. Введіть ще раз:")
        return

    data = await state.get_data()
    user = message.from_user
    booking_id = db.create_booking(
        user_id=user.id,
        username=user.username,
        client_name=data["client_name"],
        phone=phone,
        service=data["service"],
        booking_date=data["booking_date"],
        booking_time=data["booking_time"],
    )

    is_admin = user.id == ADMIN_CHAT_ID
    await state.clear()

    if booking_id is None:
        await message.answer(
            "На жаль, цей час щойно зайняли. Оберіть інший слот через «Записатися онлайн».",
            reply_markup=main_menu_keyboard(is_admin=is_admin),
        )
        return

    await message.answer(
        f"Заявку №{booking_id} прийнято!\n\n"
        f"Послуга: {data['service']}\n"
        f"Дата: {data['booking_date']} о {data['booking_time']}\n"
        "Статус: очікує підтвердження адміністратора.",
        reply_markup=main_menu_keyboard(is_admin=is_admin),
    )

    if ADMIN_CHAT_ID:
        user_tag = f"@{user.username}" if user.username else f"id:{user.id}"
        admin_text = (
            f"Нова заявка #{booking_id}\n"
            f"Клієнт: {data['client_name']} ({user_tag})\n"
            f"Телефон: {phone}\n"
            f"Послуга: {data['service']}\n"
            f"Дата і час: {data['booking_date']} о {data['booking_time']}"
        )
        await bot.send_message(
            chat_id=ADMIN_CHAT_ID,
            text=admin_text,
            reply_markup=admin_action_keyboard(booking_id),
        )


@router.callback_query(F.data.startswith("adm:"))
async def admin_decide(callback: CallbackQuery, bot: Bot) -> None:
    if not callback.from_user or callback.from_user.id != ADMIN_CHAT_ID:
        await callback.answer("Недостатньо прав.", show_alert=True)
        return

    _, action, id_str = callback.data.split(":")
    booking_id = int(id_str)
    booking = db.get_booking(booking_id)
    if not booking:
        await callback.answer("Запис не знайдено.", show_alert=True)
        return

    new_status = "confirmed" if action == "confirm" else "cancelled"
    db.update_status(booking_id, new_status)

    status_label = STATUS_LABELS[new_status]
    await callback.message.edit_text(
        f"{callback.message.text}\n\nРішення: {status_label}"
    )
    await callback.answer(status_label)

    client_msg = (
        f"Ваш запис №{booking_id} ({booking['booking_date']} о {booking['booking_time']}) "
        f"{'підтверджено. Чекаємо на вас!' if new_status == 'confirmed' else 'скасовано. Оберіть інший час у меню.'}"
    )
    try:
        await bot.send_message(chat_id=booking["user_id"], text=client_msg)
    except Exception:
        logging.warning("Could not notify user %s", booking["user_id"])


@router.message(F.text == "Мої записи")
async def my_bookings(message: Message) -> None:
    items = db.get_user_bookings(message.from_user.id)
    if not items:
        await message.answer("У вас поки немає записів. Натисніть «Записатися онлайн».")
        return

    lines = ["Ваші останні записи:"]
    for item in items:
        status_text = STATUS_LABELS.get(item["status"], item["status"])
        lines.append(
            f"#{item['id']} — {item['booking_date']} {item['booking_time']} | "
            f"{item['service']} ({status_text})"
        )
    await message.answer("\n".join(lines))


@router.message(F.text == "Контакти")
async def contacts(message: Message) -> None:
    await message.answer(
        f"{BUSINESS_NAME}\n"
        "Адреса: вул. Київська, 48\n"
        "Графік: щодня з 10:00 до 21:00\n"
        "Телефон: +38 (098) 000-00-00"
    )


@router.message(Command("stats"))
@router.message(F.text == "Статистика (адмін)")
async def stats_handler(message: Message) -> None:
    if not message.from_user or message.from_user.id != ADMIN_CHAT_ID:
        await message.answer("Команда доступна лише адміністратору.")
        return

    s = db.get_stats()
    await message.answer(
        f"Статистика {BUSINESS_NAME}:\n"
        f"За сьогодні: {s['today']}\n"
        f"Усього заявок: {s['total']}\n"
        f"Підтверджено: {s['confirmed']}\n"
        f"Очікують: {s['pending']}\n"
        f"Скасовано: {s['cancelled']}"
    )


async def main() -> None:
    if not BOT_TOKEN:
        raise RuntimeError("Вкажіть BOT_TOKEN у файлі .env")

    db.init_db()
    bot = Bot(token=BOT_TOKEN)
    dp = Dispatcher()
    dp.include_router(router)
    logging.info("BookFlow bot started")
    await dp.start_polling(bot)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
