import player from "../assets/field/player.webp?no-inline";
import pitcher from "../assets/field/pitcher.webp?no-inline";
import batter from "../assets/field/batter.webp?no-inline";
import search from "../assets/field/search.webp?no-inline";
import spot from "../assets/field/spot.webp?no-inline";

const portraits = { player, pitcher, batter };
const scenes = { search, spot };

export default function PlayerSilhouette({ size = 56, role = "pitcher" }) {
  return <img className="player-silhouette" src={portraits[role]} alt="선수 기본 실루엣" width={size} height={size} />;
}

export function SpotArt({ name, size = 56 }) {
  return <img className="player-silhouette" src={scenes[name]} alt="" width={size} height={size} />;
}
