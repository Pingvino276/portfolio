from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).parent / "bookings.db"


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create bookings table if it does not exist."""
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS bookings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                username TEXT,
                client_name TEXT NOT NULL,
                phone TEXT NOT NULL,
                service TEXT NOT NULL,
                booking_date TEXT NOT NULL,
                booking_time TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
            )
            """
        )
        conn.commit()


def get_taken_slots(booking_date: str) -> set[str]:
    """Return booked times for a given date excluding cancelled entries."""
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT booking_time FROM bookings
            WHERE booking_date = ? AND status != 'cancelled'
            """,
            (booking_date,),
        ).fetchall()
    return {row["booking_time"] for row in rows}


def create_booking(
    user_id: int,
    username: str | None,
    client_name: str,
    phone: str,
    service: str,
    booking_date: str,
    booking_time: str,
) -> int | None:
    """Insert a booking if the slot is still free; return booking ID or None."""
    with _connect() as conn:
        existing = conn.execute(
            """
            SELECT id FROM bookings
            WHERE booking_date = ? AND booking_time = ? AND status != 'cancelled'
            """,
            (booking_date, booking_time),
        ).fetchone()
        if existing:
            return None

        cursor = conn.execute(
            """
            INSERT INTO bookings (
                user_id, username, client_name, phone, service, booking_date, booking_time, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
            """,
            (user_id, username, client_name, phone, service, booking_date, booking_time),
        )
        conn.commit()
        return int(cursor.lastrowid)


def get_booking(booking_id: int) -> dict[str, Any] | None:
    """Fetch single booking by ID."""
    with _connect() as conn:
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
    return dict(row) if row else None


def update_status(booking_id: int, status: str) -> bool:
    """Update booking status ('confirmed' or 'cancelled')."""
    with _connect() as conn:
        cursor = conn.execute(
            "UPDATE bookings SET status = ? WHERE id = ?",
            (status, booking_id),
        )
        conn.commit()
        return cursor.rowcount > 0


def get_user_bookings(user_id: int, limit: int = 5) -> list[dict[str, Any]]:
    """Return recent bookings for a client."""
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT * FROM bookings
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()
    return [dict(row) for row in rows]


def get_stats() -> dict[str, int]:
    """Return summary counts for admin statistics."""
    with _connect() as conn:
        total = conn.execute("SELECT COUNT(*) FROM bookings").fetchone()[0]
        confirmed = conn.execute(
            "SELECT COUNT(*) FROM bookings WHERE status = 'confirmed'"
        ).fetchone()[0]
        pending = conn.execute(
            "SELECT COUNT(*) FROM bookings WHERE status = 'pending'"
        ).fetchone()[0]
        cancelled = conn.execute(
            "SELECT COUNT(*) FROM bookings WHERE status = 'cancelled'"
        ).fetchone()[0]
        today_count = conn.execute(
            "SELECT COUNT(*) FROM bookings WHERE date(created_at) = date('now', 'localtime')"
        ).fetchone()[0]

    return {
        "total": int(total),
        "confirmed": int(confirmed),
        "pending": int(pending),
        "cancelled": int(cancelled),
        "today": int(today_count),
    }
