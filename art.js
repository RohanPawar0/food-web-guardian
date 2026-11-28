// Hand-drawn SVG illustrations for each organism (side-view, field-guide style).
// All drawings use viewBox 0 0 100 60, so they scale cleanly on any screen.

const ART = {
  grass: `
    <svg viewBox="0 0 100 60" aria-hidden="true">
      <path d="M50 60 Q48 30 40 4 Q54 28 56 60 Z" fill="#4f9a3c"/>
      <path d="M44 60 Q38 36 22 14 Q42 32 50 60 Z" fill="#62ad47"/>
      <path d="M56 60 Q62 34 80 12 Q66 36 62 60 Z" fill="#62ad47"/>
      <path d="M36 60 Q28 44 12 34 Q32 42 42 60 Z" fill="#3f8531"/>
      <path d="M64 60 Q72 44 90 36 Q74 46 70 60 Z" fill="#3f8531"/>
      <path d="M52 30 Q58 16 66 6 Q58 20 55 34 Z" fill="#7cc35a"/>
      <ellipse cx="66" cy="6" rx="3" ry="5" fill="#b9a25a"/>
      <ellipse cx="40" cy="5" rx="2.5" ry="4.5" fill="#b9a25a"/>
    </svg>`,

  grasshopper: `
    <svg viewBox="0 0 100 60" aria-hidden="true">
      <path d="M84 25 Q92 10 99 5" stroke="#5c7a24" stroke-width="1.4" fill="none"/>
      <path d="M81 25 Q85 10 90 3" stroke="#5c7a24" stroke-width="1.4" fill="none"/>
      <path d="M22 35 Q30 25 60 24 Q76 24 80 30 Q82 37 76 39 Q58 43 30 41 Q22 40 22 35 Z" fill="#86ad38"/>
      <path d="M32 29 Q52 22 74 27 L72 31 Q52 28 34 33 Z" fill="#6d9129"/>
      <ellipse cx="82" cy="31" rx="7" ry="7.5" fill="#94bb42"/>
      <circle cx="85" cy="29" r="1.8" fill="#1d2a10"/>
      <path d="M58 36 L52 38 L33 12 L39 9 Z" fill="#6d9129"/>
      <path d="M35 11 L19 52" stroke="#5c7a24" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M19 52 L13 53" stroke="#5c7a24" stroke-width="2" stroke-linecap="round"/>
      <path d="M72 39 L76 52 M66 40 L63 52" stroke="#5c7a24" stroke-width="2" stroke-linecap="round"/>
    </svg>`,

  rabbit: `
    <svg viewBox="0 0 100 60" aria-hidden="true">
      <path d="M63 22 Q56 3 61 1 Q68 1 69 20 Z" fill="#9c7f62"/>
      <path d="M69 20 Q70 1 76 2 Q80 6 74 22 Z" fill="#8a6f54"/>
      <path d="M64 19 Q60 7 62 4 Q65 8 66 19 Z" fill="#d9b9a0"/>
      <ellipse cx="44" cy="40" rx="27" ry="17" fill="#a68a6d"/>
      <ellipse cx="72" cy="29" rx="12.5" ry="10.5" fill="#a68a6d"/>
      <ellipse cx="40" cy="44" rx="16" ry="10" fill="#97795c"/>
      <circle cx="18" cy="35" r="5.5" fill="#efe6da"/>
      <ellipse cx="38" cy="55" rx="15" ry="4" fill="#8a6f54"/>
      <rect x="62" y="40" width="7" height="15" rx="3" fill="#97795c"/>
      <ellipse cx="67" cy="55.5" rx="6" ry="3" fill="#8a6f54"/>
      <circle cx="76" cy="26" r="2" fill="#1e140c"/>
      <circle cx="84" cy="31" r="1.4" fill="#5a3b2e"/>
    </svg>`,

  frog: `
    <svg viewBox="0 0 100 60" aria-hidden="true">
      <path d="M20 48 Q18 30 40 24 Q62 18 76 26 Q87 32 85 40 Q81 49 70 49 Z" fill="#5f9a4a"/>
      <path d="M30 36 Q46 30 62 33" stroke="#4a7d38" stroke-width="2" fill="none"/>
      <ellipse cx="44" cy="30" rx="4" ry="2.5" fill="#3f6e2f"/>
      <ellipse cx="58" cy="27" rx="3" ry="2" fill="#3f6e2f"/>
      <circle cx="70" cy="22" r="6.5" fill="#6aa853"/>
      <circle cx="71" cy="21" r="3" fill="#d9b23a"/>
      <circle cx="71.5" cy="21" r="1.6" fill="#141a0e"/>
      <path d="M71 37 Q79 38 85 35" stroke="#2e4f24" stroke-width="1.4" fill="none"/>
      <path d="M22 46 Q30 30 47 40 Q51 50 41 54 L15 56 Q10 54 17 51 Z" fill="#558c42"/>
      <path d="M66 46 L69 56 L79 57 L77 54 L72 53 L71 46 Z" fill="#558c42"/>
      <ellipse cx="72" cy="45" rx="9" ry="4" fill="#c9d98a" opacity=".7"/>
    </svg>`,

  snake: `
    <svg viewBox="0 0 100 60" aria-hidden="true">
      <path d="M6 48 C18 30 30 60 44 43 C56 28 64 54 76 38 Q81 31 86 30" stroke="#7a6a32" stroke-width="8" fill="none" stroke-linecap="round"/>
      <path d="M6 48 C18 30 30 60 44 43 C56 28 64 54 76 38 Q81 31 86 30" stroke="#a9975a" stroke-width="3" fill="none" stroke-linecap="round" stroke-dasharray="2 5"/>
      <ellipse cx="88" cy="29.5" rx="8" ry="5" fill="#7a6a32"/>
      <circle cx="91" cy="27.5" r="1.4" fill="#1b1608"/>
      <path d="M95.5 30 L99.5 28 M95.5 30 L99.5 32" stroke="#b5413a" stroke-width="1.1"/>
    </svg>`,

  eagle: `
    <svg viewBox="0 0 100 60" aria-hidden="true">
      <path d="M50 24 C43 18 28 12 2 18 C8 20 12 22 14 25 C10 25 8 27 7 29 C18 27 30 29 44 35 L46 46 L41 57 L50 52 L59 57 L54 46 L56 35 C70 29 82 27 93 29 C92 27 90 25 86 25 C88 22 92 20 98 18 C72 12 57 18 50 24 Z" fill="#5b4636"/>
      <path d="M2 18 L6 22 M7 16 L10 21 M12 15 L15 20 M98 18 L94 22 M93 16 L90 21 M88 15 L85 20" stroke="#3e2f24" stroke-width="1.4"/>
      <path d="M44 35 C46 30 54 30 56 35 L54 46 L46 46 Z" fill="#4a382b"/>
      <circle cx="50" cy="20" r="6" fill="#f2ede1"/>
      <path d="M49 23 L53 27 L51 23 Z" fill="#e0a22e"/>
      <circle cx="52" cy="19" r="1.1" fill="#1a120b"/>
      <path d="M41 57 L50 52 L59 57 L56 50 L44 50 Z" fill="#efe9dc"/>
    </svg>`,

  fungi: `
    <svg viewBox="0 0 100 60" aria-hidden="true">
      <path d="M0 56 Q50 50 100 56 L100 60 L0 60 Z" fill="#6b4f36"/>
      <rect x="24" y="34" width="7" height="20" rx="2" fill="#efe3cf"/>
      <path d="M12 36 Q27 10 43 36 Z" fill="#b5653e"/>
      <circle cx="22" cy="28" r="2" fill="#efe3cf"/><circle cx="32" cy="24" r="1.6" fill="#efe3cf"/>
      <rect x="47" y="42" width="5" height="12" rx="2" fill="#efe3cf"/>
      <path d="M40 44 Q49.5 30 59 44 Z" fill="#c47a4a"/>
      <rect x="66" y="22" width="18" height="6" rx="3" fill="#8fb3a8"/>
      <rect x="70" y="34" width="16" height="6" rx="3" fill="#8fb3a8" transform="rotate(-20 78 37)"/>
      <rect x="63" y="44" width="14" height="6" rx="3" fill="#8fb3a8" transform="rotate(15 70 47)"/>
      <circle cx="90" cy="44" r="3" fill="#a7c4ba"/><circle cx="88" cy="22" r="2.5" fill="#a7c4ba"/>
    </svg>`,
};
