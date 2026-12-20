// Original vector counters with a distinct outline and motif for each role.
import {writeFileSync} from 'node:fs';
const colors={baron:['#821e35','#ffd681'],warrior:['#195d52','#90e2cc'],harpooner:['#8b4825','#ffd899'],hunter:['#155071','#8ad4f7'],white:['#34445d','#f2eee0'],saira:['#464789','#7df3ff']};
for(const [role,[bg,fg]] of Object.entries(colors)){
 const shark=['white','hunter'].includes(role);
 const mask=`<path fill="url(#skin)" d="M46 61 23 32 30 77 15 70 42 103 70 118 91 106 128 116 110 91 131 78 109 73 116 42 92 57 77 27 61 39Z"/>
 <path fill="#122637" d="m44 60 22 11-11 6Zm54 0L81 77l-8-6ZM47 85q24 9 46-1l-19 24H63Z"/>
 <path fill="#ff6046" d="m47 64 13 7-6 1Zm46 0-14 7 6 1Z"/>
 <path fill="#fff4d7" d="m53 88 6 9 2-7 7 9 4-8 5 7 8-10-12 2Z"/>`;
 const icon=shark?`<path fill="url(#skin)" d="M8 69 35 77Q48 62 63 58L60 23Q81 33 86 58 117 59 134 75L111 84 125 88Q109 101 78 93L59 117 60 90 36 84 15 101 23 82Z"/>
 <path fill="#e6ffff" d="M39 82q39 4 64-6l9 8 12 4-38 7-18-7Z"/><path fill="#112234" d="m131 76-35 6 20 7 5-2-12-4Z"/>
 <path fill="white" d="m117 80-3 5-4-4-2 4-6-2Z"/><circle cx="110" cy="70" r="3.5" fill="#90192d"/><path d="m86 67-4 13m-3-13-4 12m-3-12-4 10" stroke="#112234" stroke-width="2"/>
 ${role==='white'?'<path d="m88 45 10 30m-20-32 12 28M55 52l-8 41" stroke="#d95c52" stroke-width="4"/>':''}`:
 role==='saira'?`<path fill="#0d1837" d="M25 118Q13 83 30 42T75 18Q103 15 118 84L110 120Z"/>
 <path fill="url(#skin)" d="M35 74 17 53 26 85 41 90 63 111 54 124 94 124 79 108 101 89 117 86 128 53 106 72 103 53 65 32Z"/>
 <path fill="#193559" d="M37 60Q43 24 79 22T109 75Q78 31 37 71Zm4 15 20 4-8 5Zm58 0-20 4 8 5ZM62 94h18l-9 4Z"/>
 <path fill="#fee8aa" d="m46 44 24 8 26-10-25 16Zm25 9 5 7-5 8-5-8Z"/>`:
 mask+(role==='baron'?'<path fill="#ffca61" d="M43 45 34 18 58 34 70 9 82 34 106 18 97 45Z"/><path stroke="#ffcb58" stroke-width="5" fill="none" d="M52 101q-6 20 13 13m20-14q6 20-11 14"/>':role==='harpooner'?'<path stroke="#f6c97d" stroke-width="6" d="M31 126 106 39"/><path fill="#f9e5bc" d="m118 22-8 36-7-12-18-7Z"/>':'<path fill="#f8efd9" d="M70 32 75 52 70 67 65 52Z"/>');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="432" height="432" viewBox="0 0 144 144">
 <defs><linearGradient id="skin" x2=".3" y2="1"><stop stop-color="${fg}"/><stop offset=".54" stop-color="${fg}"/><stop offset="1" stop-color="${bg}"/></linearGradient><radialGradient id="sea"><stop stop-color="${bg}"/><stop offset="1" stop-color="#071423"/></radialGradient></defs>
 <circle cx="72" cy="72" r="70" fill="url(#sea)" stroke="#111825" stroke-width="3"/>
 <circle cx="72" cy="72" r="65" fill="none" stroke="${fg}" stroke-width="2"/>
 <circle cx="72" cy="72" r="60" fill="none" stroke="${bg}" stroke-width="6" stroke-dasharray="26 3 2 3"/>
 ${icon}<path d="M66 134 72 127 78 134 72 142Z" fill="${fg}"/></svg>`;
 writeFileSync('assets/blood-tide/'+role+'.svg',svg);
}
