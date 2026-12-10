import silhouette from "../assets/player-silhouette.png?no-inline";

export default function PlayerSilhouette({ size = 56 }) {
  return <img className="player-silhouette" src={silhouette} alt="선수 기본 실루엣" width={size} height={size} />;
}
