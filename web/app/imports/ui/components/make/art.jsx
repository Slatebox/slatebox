// The little pictures on "What should we make?": one hand, one light (top left), 160 x 90, each the thing itself on a tinted
// field, with no words and no icons. Slatebox's own drawings (CREDITS.json). Loaded after the page has drawn (MakeTile).
import React from 'react'
import { WELLS } from '../../../api/common/make/wells.mjs'

const V = ({ bg, children }) => <svg viewBox="0 0 160 90" width="100%" height="100%" style={{ display: 'block' }} aria-hidden="true" focusable="false"><rect width="160" height="90" fill={bg} />{children}</svg>
const G = '#254b3b', CREAM = '#fffaf0', AMBER = '#f7b94c', RED = '#dc4a31', ROSE = '#efb3a7', SKYB = '#9fc8dc', LILAC = '#b9aee0', MINT = '#a9d0b8', INK = '#1c2f27', WINE = '#6a1c38', BLUE = '#2f4d9a'
const Sh = ({ x, y, w, h, r = 2, dx = 2, dy = 3 }) => <rect x={x + dx} y={y + dy} width={w} height={h} rx={r} fill="#0d2018" opacity=".14" />
const Pg = ({ x, y, w, h, c = CREAM, r = 2, children }) => <g><Sh x={x} y={y} w={w} h={h} r={r} /><rect x={x} y={y} width={w} height={h} rx={r} fill={c} />{children && <g transform={`translate(${x} ${y})`}>{children}</g>}</g>
const L = ({ x, y, w, c = INK, h = 2.6, o = 1 }) => <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={c} opacity={o} />
const Lane = ({ x, c, cards, on }) => <g><rect x={x} y="13" width="40" height="64" rx="4" fill={c} />{on && <rect x={x} y="13" width="40" height="64" rx="4" fill="none" stroke={AMBER} strokeWidth="2.4" />}<L x={x + 5} y="19" w="17" />{cards.map((k, i) => <g key={i}><rect x={x + 4} y={27 + i * 15} width="32" height="12" rx="2.5" fill="#fff" /><L x={x + 8} y={31.5 + i * 15} w={k} o=".45" /></g>)}</g>
export const ART = {
  invitation: <V bg={WELLS['invitation']}>
    <path d="M38 50L80 20L122 50V84H38Z" fill={WINE} />
    <Pg x={52} y={9} w={56} h={62} r={1.5}><g transform="translate(28 21)"><path d="M0 10C-16 4 -17 -9 -8 -11C-3 -12 0 -8 0 -5C0 -8 3 -12 8 -11C17 -9 16 4 0 10Z" fill={RED} /></g><L x={14} y={38} w={28} /><L x={19} y={44} w={18} o=".5" /></Pg>
    <path d="M38 50L80 72L122 50V84H38Z" fill="#872b4a" /><path d="M38 84L74 66M122 84L86 66" stroke={WINE} strokeWidth="1.6" />
  </V>,
  ship: <V bg={WELLS['ship']}>
    <Pg x={14} y={12} w={132} h={66} r={4} />
    {[[22, 21, 38, MINT], [40, 34, 44, SKYB], [66, 47, 40, LILAC], [88, 60, 30, ROSE]].map(([x, y, w, c]) => <rect key={y} x={x} y={y} width={w} height="8.5" rx="4.2" fill={c} />)}
    <path d="M125 18V72" stroke={RED} strokeWidth="2.4" /><path d="M125 17H139L134.500 22.500L139 28H125Z" fill={RED} />
  </V>,
  flyer: <V bg={WELLS['flyer']}>
    <g transform="rotate(-5 80 45)"><Pg x={51} y={5} w={58} h={78} r={1.500}>
      <rect width="58" height="60" rx="1.500" fill={BLUE} /><circle cx="29" cy="27" r="14" fill="#f7c65b" />{Array.from({ length: 12 }, (_, i) => <path key={i} d="M29 8V2.500" stroke="#f7c65b" strokeWidth="3" strokeLinecap="round" transform={`rotate(${i * 30} 29 27)`} />)}
      <L x={9} y={50} w={40} c={CREAM} h={4} />
      {[0, 1, 2, 3, 4, 5].map(i => <g key={i}><path d={`M${i * 9.700} 60V78`} stroke="#c9bfa8" strokeWidth=".9" /><path d={`M${i * 9.700 + 4.800} 64V74`} stroke={INK} strokeWidth="1.500" opacity=".6" /></g>)}</Pg></g>
  </V>,
  week: <V bg={WELLS['week']}><Lane x={12} c="#e9f3ef" cards={[18, 13, 20]} /><Lane x={60} c="#fff0d2" cards={[20, 14]} on /><Lane x={108} c="#e9f3ef" cards={[15]} /></V>,
  presentation: <V bg={WELLS['presentation']}>
    <Pg x={26} y={8} w={92} h={52} c="#8b98d6" r={3} /><Pg x={34} y={16} w={92} h={52} c="#a9b4e6" r={3} />
    <Pg x={42} y={24} w={92} h={54} c={BLUE} r={3}><path d="M92 24V51A3 3 0 0 1 89 54H46A29 29 0 0 1 92 21Z" fill={RED} /><L x={9} y={12} w={36} c={CREAM} h={5} /><L x={9} y={21} w={26} c={CREAM} h={5} /><L x={9} y={42} w={20} c={CREAM} o=".7" /></Pg>
  </V>,
  course: <V bg={WELLS['course']}>
    <path d="M14 74C34 74 34 52 54 52S72 68 90 62S102 34 122 32" fill="none" stroke="#7fb096" strokeWidth="3" strokeDasharray="1 7" strokeLinecap="round" />
    {[[14, 74, MINT], [54, 52, SKYB], [90, 62, ROSE]].map(([x, y, c]) => <g key={x}><circle cx={x} cy={y} r="10" fill={c} /><path d={`M${x - 4} ${y}l3 3.500 5.500 -6.500`} stroke={G} strokeWidth="2.600" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>)}
    <g transform="translate(126 29)"><path d="M-8 12L-12 32L0 25L12 32L8 12Z" fill={RED} /><path d={Array.from({ length: 24 }, (_, i) => { const a = i / 24 * 6.283, r = i % 2 ? 15.500 : 19; return (i ? 'L' : 'M') + (Math.cos(a) * r).toFixed(1) + ' ' + (Math.sin(a) * r).toFixed(1) }).join('') + 'Z'} fill={AMBER} /><path d="M0 -9L2.700 -3L9 -2.500L4.200 1.700L5.700 8L0 4.600L-5.700 8L-4.200 1.700L-9 -2.500L-2.700 -3Z" fill={CREAM} /></g>
  </V>,
  post: <V bg={WELLS['post']}>
    <Pg x={50} y={6} w={60} h={76} c={SKYB} r={4}><circle cx="30" cy="38" r="17" fill={AMBER} /><path d="M0 42Q7.500 36 15 42T30 42T45 42T60 42V72Q60 76 56 76H4Q0 76 0 72Z" fill={BLUE} /><path d="M0 55Q7.500 49 15 55T30 55T45 55T60 55" stroke={SKYB} strokeWidth="2.400" fill="none" /></Pg>
    <g transform="translate(112 66)"><circle r="12.500" fill={CREAM} /><path d="M0 7C-9 1.500 -8 -5.500 -3.600 -5.500C-1.500 -5.500 0 -4 0 -2.500C0 -4 1.500 -5.500 3.600 -5.500C8 -5.500 9 1.500 0 7Z" fill={RED} /></g>
  </V>,
  lookback: <V bg={WELLS['lookback']}>
    {[[20, 18, -6, MINT, 'M-7 0H7M0 -7V7'], [61, 27, 3, AMBER, 'M-8 0Q-4 -7 0 0T8 0'], [102, 17, -2, ROSE, 'M-7 6L6 -6M-3 -7H7V3']].map(([x, y, a, c, d]) => <g key={x} transform={`rotate(${a} ${x + 19} ${y + 19})`}><Pg x={x} y={y} w={39} h={42} c={c} r={1.500}><path d={d} transform="translate(19.500 17)" stroke={INK} strokeWidth="3.200" fill="none" strokeLinecap="round" strokeLinejoin="round" /><L x={8} y={33} w={23} o=".4" /></Pg></g>)}
  </V>,
  infographic: <V bg={WELLS['infographic']}><Pg x={18} y={10} w={124} h={70} r={3}><circle cx="34" cy="35" r="18" fill="none" stroke="#dfe6dc" strokeWidth="10" /><path d="M34 17A18 18 0 1 1 17 41" fill="none" stroke={RED} strokeWidth="10" />{[[66, 22, SKYB], [79, 34, LILAC], [92, 27, AMBER], [105, 46, G]].map(([x, h, c]) => <rect key={x} x={x} y={59 - h} width="9.500" height={h} rx="1.500" fill={c} />)}</Pg></V>,
  flow: <V bg={WELLS['flow']}><g stroke={G} strokeWidth="2.400" fill="none"><path d="M48 45H62M98 45H112M80 27V16H128V32M80 63V74H128V58" /></g><Pg x={14} y={33} w={34} h={24} c={MINT} r={5} /><path d="M82 25L104 46L82 67L60 46Z" fill="#0d2018" opacity=".14" /><path d="M80 24L102 45L80 66L58 45Z" fill={AMBER} /><Pg x={112} y={33} w={34} h={24} c={SKYB} r={5} /><L x={21} y={43.500} w={20} /><L x={71} y={43.500} w={18} /><L x={119} y={43.500} w={20} /></V>,
  deals: <V bg={WELLS['deals']}>{[[16, 128, MINT], [28, 104, SKYB], [41, 78, LILAC], [55, 50, G]].map(([x, w, c], i) => <Pg key={i} x={x} y={12 + i * 17.500} w={w} h={13} c={c} r={6.500} />)}<L x={68} y={69.500} w={24} c={CREAM} /></V>,
  golive: <V bg={WELLS['golive']}><Pg x={14} y={26} w={48} h={42} r={4}><L x={8} y={10} w={24} /><L x={8} y={19} w={32} o=".4" /><L x={8} y={28} w={26} o=".4" /></Pg><Pg x={98} y={26} w={48} h={42} c={G} r={4}><path d="M14 21l7 8 13 -16" stroke={AMBER} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></Pg><path d="M66 47H91M84 40L92 47L84 54" stroke={G} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></V>,
  feedback: <V bg={WELLS['feedback']}><Pg x={18} y={12} w={70} h={36} r={9} /><path d="M32 46L28 60L46 47Z" fill={CREAM} /><L x={29} y={24} w={46} /><L x={29} y={32} w={30} o=".4" /><Pg x={72} y={40} w={70} h={34} c={WINE} r={9} /><path d="M128 72L133 84L114 73Z" fill={WINE} />{[0, 1, 2, 3].map(i => <circle key={i} cx={88 + i * 13} cy="57" r="4.200" fill={i < 3 ? AMBER : '#9a5069'} />)}</V>,
  money: <V bg={WELLS['money']}><Pg x={18} y={12} w={124} h={66} r={4}>{[0, 1, 2, 3].map(i => <g key={i}><L x={10} y={10 + i * 13.500} w={[34, 26, 38, 22][i]} o=".55" /><rect x="58" y={8 + i * 13.500} width={[52, 30, 42, 18][i]} height="7" rx="3.500" fill={[G, SKYB, AMBER, ROSE][i]} /></g>)}</Pg></V>,
  plan: <V bg={WELLS['plan']}><path d="M0 72C40 72 40 30 82 34S126 24 160 14V34C126 44 116 52 82 53S40 90 0 90Z" fill={G} /><path d="M4 81C42 78 42 42 82 43.500S126 33 158 24" fill="none" stroke={AMBER} strokeWidth="2" strokeDasharray="7 6" />{[[48, 36, RED], [98, 12, AMBER]].map(([x, y, c]) => <path key={x} d={`M${x} ${y + 24}C${x - 13} ${y + 8} ${x - 9} ${y - 4} ${x} ${y - 4}S${x + 13} ${y + 8} ${x} ${y + 24}Z`} fill={c} />)}</V>,
  story: <V bg={WELLS['story']}><Pg x={57} y={4} w={46} h={82} c={INK} r={7}><rect x="3" y="3" width="40" height="76" rx="4.500" fill={RED} /><path d="M3 50L22 30L43 52V74.500Q43 79 38.500 79H7.500Q3 79 3 74.500Z" fill={WINE} /><circle cx="31" cy="23" r="7" fill={AMBER} /><L x={7} y={7} w={14} c={CREAM} h={1.800} /><L x={24} y={7} w={14} c={CREAM} h={1.800} o=".5" /></Pg></V>,
  poster: <V bg={WELLS['poster']}><Pg x={49} y={4} w={62} h={82} c={RED} r={1}><circle cx="31" cy="51" r="25" fill={INK} /><circle cx="31" cy="51" r="18.500" fill="none" stroke="#3c5248" strokeWidth="1.200" /><circle cx="31" cy="51" r="13.500" fill="none" stroke="#3c5248" strokeWidth="1.200" /><circle cx="31" cy="51" r="8" fill={AMBER} /><circle cx="31" cy="51" r="1.800" fill={INK} /><L x={7} y={7} w={48} c={CREAM} h={6.500} /><L x={7} y={16.500} w={30} c={CREAM} h={3} /></Pg></V>,
  card: <V bg={WELLS['card']}><g transform="rotate(4 80 45)"><path d="M46 14L80 22V80L46 72Z" fill="#e9dcc0" /><Pg x={80} y={16} w={44} h={60} c={SKYB} r={1.500}><circle cx="22" cy="26" r="12" fill={RED} /><path d="M22 38Q20 48 24 58" stroke={INK} strokeWidth="1.800" fill="none" /></Pg></g></V>,
  menu: <V bg={WELLS['menu']}><Pg x={52} y={4} w={56} h={82} c={G} r={2}><path d="M20 10V20M24 10V20M16 10V18Q16 22 20 22T24 20M20 22V32" stroke={AMBER} strokeWidth="2" fill="none" strokeLinecap="round" /><path d="M37 10C32 14 33 22 37 22V32" stroke={AMBER} strokeWidth="2.400" fill="none" strokeLinecap="round" />{[42, 51, 60, 69].map((y, i) => <g key={y}><L x={8} y={y} w={[24, 18, 26, 20][i]} c={CREAM} /><L x={41} y={y} w={7} c={AMBER} /></g>)}</Pg></V>,
  'business-card': <V bg={WELLS['business-card']}><g transform="rotate(-7 80 45)"><Pg x={52} y={28} w={82} h={46} c={RED} r={2.500} /><Pg x={28} y={14} w={82} h={46} r={2.500}><circle cx="17" cy="17" r="7" fill={RED} /><L x={10} y={31} w={32} /><L x={10} y={37} w={22} o=".4" /></Pg></g></V>,
  logo: <V bg={WELLS['logo']}><circle cx="60" cy="45" r="27" fill={G} /><path d="M80 18A27 27 0 0 1 80 72A33 33 0 0 0 80 18Z" fill={AMBER} /><path d="M80 18H113V45A27 27 0 0 1 86 72H80Z" fill={RED} /></V>,
  size: <V bg={WELLS['size']}><Pg x={52} y={14} w={56} h={60} r={2} /><path d="M38 14V74M34 18L38 14L42 18M34 70L38 74L42 70M52 84H108M56 80L52 84L56 88M104 80L108 84L104 88" stroke={G} strokeWidth="2.400" fill="none" strokeLinecap="round" strokeLinejoin="round" /></V>,
  certificate: <V bg={WELLS['certificate']}><Pg x={34} y={12} w={92} h={64} r={2}><rect x="5" y="5" width="82" height="54" fill="none" stroke={BLUE} strokeWidth="1.800" /><L x={24} y={15} w={44} c={BLUE} h={5} /><L x={18} y={27} w={56} o=".45" /><L x={14} y={47} w={22} /></Pg><path d="M103 62L99 82L107 77L115 82L111 62Z" fill={BLUE} /><circle cx="107" cy="59" r="10" fill={RED} /><circle cx="107" cy="59" r="4.500" fill={CREAM} /></V>,
  ticket: <V bg={WELLS['ticket']}><g transform="rotate(-7 80 45)"><path d="M34 24H122V38A7 7 0 0 0 122 52V66H34V52A7 7 0 0 0 34 38Z" fill="#0d2018" opacity=".14" transform="translate(2 3)" /><path d="M34 24H122V38A7 7 0 0 0 122 52V66H34V52A7 7 0 0 0 34 38Z" fill={AMBER} /><path d="M98 27V64" stroke={WINE} strokeWidth="2" strokeDasharray="3 4" /><path d="M66 32L69.500 40.500L78.500 41L71.500 46.500L74 55.500L66 50.500L58 55.500L60.500 46.500L53.500 41L62.500 40.500Z" fill={WINE} /><path d="M106 34V56M110.500 34V56M114 34V56" stroke={WINE} strokeWidth="1.800" /></g></V>,
  empty: <V bg="transparent"><rect x="1" y="1" width="158" height="88" rx="7" fill="none" stroke="#819786" strokeWidth="1.600" strokeDasharray="5 5" /><path d="M80 33V57M68 45H92" stroke="#819786" strokeWidth="3.400" strokeLinecap="round" /></V>,
  decision: <V bg={WELLS['decision']}>
    <Pg x={16} y={14} w={60} h={62} r={4}><circle cx="13" cy="13" r="7.500" fill={MINT} /><path d="M9 13H17M13 9V17" stroke={G} strokeWidth="2.400" strokeLinecap="round" /><L x={26} y={12} w={24} />{[28, 40, 52].map((y, i) => <L key={y} x={8} y={y} w={[42, 34, 38][i]} o=".4" />)}</Pg>
    <Pg x={84} y={14} w={60} h={62} r={4}><circle cx="13" cy="13" r="7.500" fill={ROSE} /><path d="M9 13H17" stroke={WINE} strokeWidth="2.400" strokeLinecap="round" /><L x={26} y={12} w={24} />{[28, 40].map((y, i) => <L key={y} x={8} y={y} w={[36, 42][i]} o=".4" />)}</Pg>
  </V>,
  picture: <V bg={WELLS['picture']}>
    <g transform="rotate(-6 46 45)"><Pg x={16} y={17} w={60} h={52} c="#fff" r={2}><rect x="4" y="4" width="52" height="37" fill="#dfe8e0" /><path d="M10 14L24 12M12 21L30 20M34 30L48 27M16 32Q24 24 30 31" stroke={INK} strokeWidth="2.200" fill="none" strokeLinecap="round" /><circle cx="42" cy="15" r="6" fill="none" stroke={RED} strokeWidth="2.200" /></Pg></g>
    <path d="M82 45H94M90 40.500L95 45L90 49.500" stroke={G} strokeWidth="2.800" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M121 32V58" stroke={G} strokeWidth="2.200" /><Pg x={102} y={16} w={38} h={18} c={AMBER} r={3}><L x={8} y={8} w={22} /></Pg><Pg x={102} y={56} w={38} h={18} c={MINT} r={3}><L x={8} y={8} w={18} /></Pg>
  </V>,
}
/** A page half drawn, for the card that has Slatebox draw one from their words. */
export const OWN = <svg viewBox="0 0 100 100" width="100%" height="100%" style={{ display: 'block' }} aria-hidden="true" focusable="false"><rect width="100" height="100" fill="#e6e1f1" />
  <rect x="29" y="16" width="48" height="68" rx="1.500" fill="#0d2018" opacity=".14" /><rect x="27" y="13" width="48" height="68" rx="1.500" fill={CREAM} />
  <path d="M27 81V54Q35 46 43 53T59 52Q64 48 68 50V81Z" fill={MINT} /><path d="M27 55Q35 46 43 53T59 52Q64 48 68 50" fill="none" stroke={G} strokeWidth="1.800" strokeLinecap="round" /><circle cx="42" cy="31" r="8" fill={AMBER} />
  <path d="M27 81H44" stroke={G} strokeWidth="1.800" strokeLinecap="round" />
  <g transform="translate(68 50) rotate(38)"><path d="M0 0L-3.800 -8H3.800Z" fill="#f1d9b0" /><path d="M0 0L-1.500 -3.200H1.500Z" fill={INK} /><rect x="-3.800" y="-32" width="7.600" height="24" fill={RED} /><rect x="-1.300" y="-32" width="2.600" height="24" fill="#ef7a5f" /><rect x="-3.800" y="-38" width="7.600" height="6" rx="1.500" fill={INK} /></g></svg>
export default ART
