"""경기."""

from datetime import date

from sqlalchemy import Date, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base


class Game(Base):
    __tablename__ = "games"

    game_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    league: Mapped[str] = mapped_column(String(3), server_default="MLB")
    source: Mapped[str] = mapped_column(String(64), server_default="statcast")
    external_id: Mapped[str] = mapped_column(String(128))
    game_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    home_team: Mapped[str | None] = mapped_column(String(8), nullable=True)
    away_team: Mapped[str | None] = mapped_column(String(8), nullable=True)
