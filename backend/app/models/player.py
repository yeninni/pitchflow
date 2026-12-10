"""선수."""

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base


class Player(Base):
    __tablename__ = "players"

    player_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    league: Mapped[str] = mapped_column(String(3), server_default="MLB")
    source: Mapped[str] = mapped_column(String(64), server_default="statcast")
    external_id: Mapped[str] = mapped_column(String(128))
    player_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    bats: Mapped[str | None] = mapped_column(String(4), nullable=True)
    throws: Mapped[str | None] = mapped_column(String(4), nullable=True)
