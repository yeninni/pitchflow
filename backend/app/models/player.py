"""선수."""

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base


class Player(Base):
    __tablename__ = "players"

    player_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    player_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    bats: Mapped[str | None] = mapped_column(String(4), nullable=True)
    throws: Mapped[str | None] = mapped_column(String(4), nullable=True)
