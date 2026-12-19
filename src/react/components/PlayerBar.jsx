/** One name strip above / below the board. */
export function PlayerBar({ name, color, rating, adv }) {
  return (
    <div className="player-bar">
      <span className={`dot ${color === 'w' ? 'white' : 'black'}`} />
      <span className="pname">{name}</span>
      {rating ? <span className="prating">({rating})</span> : null}
      {adv > 0 ? (
        <span className="padv" title="Material advantage">
          +{adv}
        </span>
      ) : null}
    </div>
  );
}
