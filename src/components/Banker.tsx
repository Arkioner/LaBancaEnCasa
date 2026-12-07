import { useT } from '../lib/i18n'
import { getPrefs } from '../lib/prefs'
import { speak } from '../lib/util'

export type Mood = 'happy' | 'cheer' | 'think' | 'sleep'

/** Monchi, el hámster banquero. Dibujo propio en SVG; el estado cambia ojos, mofletes y animación. */
export function Banker({ mood = 'happy', size = 150 }: { mood?: Mood; size?: number }) {
  const eyes =
    mood === 'sleep' ? <path d="M70 106q8 6 16 0M114 106q8 6 16 0" /> :
    mood === 'cheer' ? <path d="M70 108q8-10 16 0M114 108q8-10 16 0" /> :
    <>
      <circle cx="78" cy="105" r="7" fill="#5B4636" stroke="none" />
      <circle cx="122" cy="105" r="7" fill="#5B4636" stroke="none" />
      <circle cx="80.5" cy="102.5" r="2.4" fill="#fff" stroke="none" />
      <circle cx="124.5" cy="102.5" r="2.4" fill="#fff" stroke="none" />
    </>
  const puff = mood === 'cheer' ? 17 : 12
  return (
    <svg className={`banker banker-${mood}`} width={size} height={size} viewBox="0 0 200 200" role="img" aria-label="Monchi">
      <g className="banker-body">
        <circle cx="55" cy="66" r="19" fill="#F3BE78" /><circle cx="55" cy="66" r="10" fill="#FFB5A7" />
        <circle cx="145" cy="66" r="19" fill="#F3BE78" /><circle cx="145" cy="66" r="10" fill="#FFB5A7" />
        <ellipse cx="100" cy="124" rx="72" ry="64" fill="#F7C98B" />
        <ellipse cx="100" cy="142" rx="44" ry="40" fill="#FFF3DC" />
        <ellipse cx="57" cy="128" rx={puff} ry={puff - 2} fill="#FFB5A7" opacity=".85" />
        <ellipse cx="143" cy="128" rx={puff} ry={puff - 2} fill="#FFB5A7" opacity=".85" />
        <g fill="none" stroke="#5B4636" strokeWidth="4" strokeLinecap="round">
          {eyes}
          <path d={mood === 'think' ? 'M92 130h16' : 'M90 126q5 7 10 0q5 7 10 0'} strokeWidth="3" />
        </g>
        <ellipse cx="100" cy="119" rx="5" ry="3.5" fill="#E88B8B" />
        {/* visera verde de cajero */}
        <path d="M50 86Q100 46 150 86L160 96Q100 70 40 96Z" fill="#7BC8A4" />
        <path d="M50 86Q100 46 150 86" fill="none" stroke="#5FAE8B" strokeWidth="5" strokeLinecap="round" />
        {/* pajarita */}
        <path d="M100 168l-18-10v20zM100 168l18-10v20z" fill="#FF8FA3" /><circle cx="100" cy="168" r="5" fill="#E86A84" />
        <ellipse cx="62" cy="160" rx="11" ry="8" fill="#F3BE78" />
        <g className="banker-coin">
          <circle cx="146" cy="154" r="15" fill="#FFD766" stroke="#E8B93A" strokeWidth="3" />
          <path d="M146 146l2.6 5.2 5.8.8-4.2 4 1 5.7-5.2-2.7-5.2 2.7 1-5.7-4.2-4 5.8-.8z" fill="#E8B93A" />
        </g>
        <ellipse cx="136" cy="164" rx="11" ry="8" fill="#F3BE78" />
      </g>
      {mood === 'sleep' && <text className="banker-zzz" x="150" y="50" fontSize="26" fontWeight="800" fill="#CDB4DB">z z</text>}
    </svg>
  )
}

/** El banquero con un bocadillo; el botón lee el mensaje en voz alta para quien aún no lee. */
export function BankerSays({ text, mood, size }: { text: string; mood?: Mood; size?: number }) {
  const t = useT()
  return (
    <div className="banker-says">
      <Banker mood={mood} size={size} />
      <div className="bubble">
        <p>{text}</p>
        <button className="icon-btn" aria-label={t('readAloud')} onClick={() => speak(text, getPrefs().lang)}>🔊</button>
      </div>
    </div>
  )
}
