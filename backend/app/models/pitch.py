"""투구."""

from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base


class Pitch(Base):
    __tablename__ = "pitches"
    __table_args__ = (
        UniqueConstraint("game_id", "at_bat_number", "pitch_number", name="uq_pitch_key"),
    )

    pitch_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    game_id: Mapped[int] = mapped_column(ForeignKey("games.game_id"), nullable=False)
    pitcher_id: Mapped[int] = mapped_column(ForeignKey("players.player_id"), nullable=False)
    batter_id: Mapped[int] = mapped_column(ForeignKey("players.player_id"), nullable=False)
    at_bat_number: Mapped[int] = mapped_column(Integer, nullable=False)
    pitch_number: Mapped[int] = mapped_column(Integer, nullable=False)
    inning: Mapped[int | None] = mapped_column(Integer, nullable=True)
    inning_topbot: Mapped[str | None] = mapped_column(String(4), nullable=True)
    pitch_type: Mapped[str | None] = mapped_column(String(8), nullable=True)
    description: Mapped[str | None] = mapped_column(String(64), nullable=True)
    events: Mapped[str | None] = mapped_column(String(64), nullable=True)
