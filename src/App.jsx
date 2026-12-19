import { useState, useMemo, useCallback, useEffect, useRef, Component, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { BarChart, Bar, LineChart, Line, ScatterChart, Scatter, XAxis, YAxis, ZAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, ReferenceLine, LabelList } from "recharts";
import { createClient } from "@supabase/supabase-js";
// Supabase config comes from .env (see .env.example). Note that Vite inlines
// VITE_* values into the production bundle — these are NOT secrets and must not
// be treated as such. That is fine here: the anon key is public by design, and
// the security boundary is RLS (see supabase/schema.sql), not key secrecy.
// Writes are restricted to authenticated users; anon gets read-only.
var SB_URL=import.meta.env.VITE_SUPABASE_URL;
var SB_KEY=import.meta.env.VITE_SUPABASE_ANON_KEY;
// Missing config used to throw here, at module load — before React mounts, so the
// error boundary could not catch it and the page rendered blank white. A deploy host
// with no environment variables set produced a silent, unexplained blank page. Record
// it instead and let the component say so on screen.
var CONFIG_ERROR=(!SB_URL||!SB_KEY)?'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY':null;
var sb=CONFIG_ERROR?null:createClient(SB_URL,SB_KEY);

// film_metadata passed 1000 rows once every rated film was enriched, and Supabase caps a select
// at 1000 server-side — .range() does not lift it, it only moves the window. A plain select was
// therefore silently dropping the newest rows: three ordinary features came back with no runtime
// and no poster, which is the shape of bug that gets blamed on the data. Pages until short.
function fetchAllMeta(){
  if(!sb)return Promise.resolve({data:[]});
  var out=[];
  var step=function(from){
    return sb.from('film_metadata').select('*').range(from,from+999).then(function(r){
      if(r.error)return{data:out,error:r.error};
      out=out.concat(r.data||[]);
      return (r.data&&r.data.length===1000)?step(from+1000):{data:out};
    });
  };
  return step(0);
}
// No TMDB token here on purpose: enrichment runs locally via `npm run enrich`
// (scripts/enrich.mjs) so the read token never reaches the browser bundle.

// ============================================================
// NEUTRAL — editorial light palette used everywhere EXCEPT the hero block
// The hero keeps its full themed palette for dramatic effect; the rest of
// the dashboard stays calm, functional, and reads the same regardless of theme.
// Only T.primary (the theme's accent color) leaks into the dashboard for pills,
// ratings, hover, etc.
// ============================================================
var NEUTRAL={
  paper:'#14181C',surface:'#1C2228',surfaceAlt:'#242A31',
  border:'#2C333B',borderStrong:'#3D4550',
  ink:'#FFFFFF',inkSoft:'#99AABB',muted:'#667788',mutedSoft:'#4A5560',
  dark:true
};

// Fault indicator: a render that threw, a price that is missing, a wrong password. NOT a low
// number -- every negative pole on a chart is VIZ_MARK now, and mixing the two back together is
// what made "worse" ambiguous in the first place. See the note above VIZ_GOOD.
//
// Theme-independent on purpose: this used to be blend(T.primary,paper,0.55), which darkened the
// accent until it was unreadable (1.9-2.7:1 on surface, well under AA) and was invisible
// outright for themes whose primary is near-black (lighthouse, lalaland). A muted terracotta
// holds 5.16:1 on surface / 5.74:1 on paper for every theme.
var NEG='#C8806B';

// ============================================================
// THEMES — 36 cinematic palettes (each used ONLY in the hero block)
// Each theme: {id, name, paper, ink, muted, mutedSoft, border, borderStrong, surface, surfaceAlt, primary, secondary?, dark?}
// `dark` is true when the theme has a dark background (affects text contrast in bars).
// Primary is the SIGNATURE accent — drives ratings gradient, year gradient, +/- gradient.
// Secondary is optional and used for accents (e.g. labels).
// ============================================================
var THEMES=[
  // Theme images live in public/themes and are cached for a year (vercel.json): replace one
  // under a new filename, and update its entry in index.html's preload list to match.
    {id:'neutral',name:'Default',dark:true,paper:'#14181C',surface:'#1C2228',surfaceAlt:'#242A31',border:'#2C333B',borderStrong:'#3D4550',ink:'#FFFFFF',inkSoft:'#99AABB',muted:'#667788',mutedSoft:'#4A5560',primary:'#3DC25A',secondary:'#F18027',chartTextColor:'#14181C',gradient:['#14181C','#181D22','#1C2228'],accentTh:'#3DC25A',accentRt:'#F18027',accentPct:'#52AAD5',dots:['#3DC25A','#F18027','#52AAD5'],metricColor:'#FFFFFF',descriptorColor:'#667788',subColor:'#99AABB'},
  {id:'matrix',name:'Matrix',dark:true,paper:'#000000',surface:'#050B05',surfaceAlt:'#0B170B',border:'#0B270B',borderStrong:'#0F3A0F',ink:'#00FF55',inkSoft:'#00CC44',muted:'#008833',mutedSoft:'#005522',primary:'#00FF55',secondary:'#FF1A1A',gradient:['#000000','#000000','#000000'],accentTh:'#00FF55',accentRt:'#00FF55',accentPct:'#FF1A1A',dots:['#00FF55','#FF1A1A','#FFFFFF'],glow:'#00FF55',chartTextColor:'#000000',metricColor:'#00FF55',descriptorColor:'#7FE0A0',subColor:'#B8F0C8',fillColor:'#00FF55',barColor:'#00C846',barDim:0.45,barHot:'#D8FFE0',tickColor:'#FF2E2E',heroBorder:'0.5px solid #0F3A0F',rain:'#00C846',figureFont:'mono',figureWeight:700,touch:{sectionFont:'"JetBrains Mono", ui-monospace, monospace',sectionStyle:{textTransform:'uppercase',letterSpacing:'0.12em',fontSize:13}}},
  {id:'amelie',name:'Amélie',dark:false,paper:'#2A4F2A',surface:'#345A34',surfaceAlt:'#3E6A3E',border:'#3E5F3E',borderStrong:'#5A7A5A',ink:'#E8AC2F',inkSoft:'#D89A1A',muted:'#B0985A',mutedSoft:'#85734A',primary:'#D2302A',secondary:'#E8AC2F',gradient:['#2F6B3A','#2F6B3A','#2F6B3A'],accentTh:'#E8AC2F',accentRt:'#E8AC2F',accentPct:'#C42820',dots:['#E8AC2F','#C42820','#2A4F2A'],metricColor:'#F7EBCF',descriptorColor:'#F0DDB0',subColor:'#EBDDB8',chartTextColor:'#FFFFFF',fillColor:'#E0352E',barColor:'#143A22',barDim:0.8,barHot:'#E0352E',heroBorder:'none',eye:'/themes/amelie-gnome.png',eyeLarge:true,figureFont:'handwrite',figureWeight:700,touch:{sectionFont:'"Caveat", "Marker Felt", cursive',sectionStyle:{fontSize:24,letterSpacing:'0'}}},
  {id:'lalaland',name:'La La Land',dark:true,paper:'#0E1B39',surface:'#1B274B',surfaceAlt:'#232F56',border:'#2F406C',borderStrong:'#42538B',ink:'#F5F0E6',inkSoft:'#E8E0CE',muted:'#8D9BC4',mutedSoft:'#61719C',primary:'#F2C230',secondary:'#F5F0E6',gradient:['#0A1A3F','#162553','#1E2D5E'],accentTh:'#F5F0E6',accentRt:'#F5F0E6',accentPct:'#1A2D5A',dots:['#F5F0E6','#FFD85A','#1A2D5A'],metricColor:'#FFFFFF',descriptorColor:'#DCD6EE',subColor:'#EFE9F7',titleColor:'#1A2D5A',chartTextColor:'#0A0F33',fillColor:'#F2C230',barColor:'#C9C2F0',barDim:0.5,barHot:'#F2C230',heroBorder:'none',heroBg:'url(/themes/lalaland-sky.jpg) center / cover no-repeat, linear-gradient(to bottom, #0A0F33 0%, #141B52 38%, #23246E 66%, #3A2A82 86%, #5A3190 100%)',figureFont:'artdeco',figureWeight:400,touch:{sectionFont:'"Limelight", "Poiret One", "Playfair Display", serif'}},
  {id:'budapest',name:'Grand Budapest',dark:false,paper:'#F5BFC8',surface:'#F5BFC8',surfaceAlt:'#F5BFC8',border:'#D8859A',borderStrong:'#8B4A6B',ink:'#5B2A4A',inkSoft:'#7B3D5C',muted:'#9C796D',mutedSoft:'#B59A8A',primary:'#8B4A6B',secondary:'#E8C97A',gradient:['#F5BFC8','#F5BFC8','#F5BFC8'],accentTh:'#8B4A6B',accentRt:'#8B4A6B',accentPct:'#E8C97A',dots:['#8B4A6B','#E8C97A','#5B2A4A'],subColor:'#8B4A6B',frame:'/themes/budapest-frame.png',frameSlice:340,frameWidth:92,figureFont:'cinzel',touch:{sectionFont:'"Cinzel", Georgia, serif',card:{border:'none',borderTop:'3px double #4A5560',borderRadius:0}}},
  {id:'mood',name:'In the Mood for Love',dark:true,paper:'#5E0710',surface:'#6E0A15',surfaceAlt:'#7E0E1A',border:'#3A0408',borderStrong:'#2A0306',ink:'#F3E6C8',inkSoft:'#E6D2A8',muted:'#D8A88A',mutedSoft:'#A86A5A',primary:'#C8302A',secondary:'#E2B65E',gradient:['#7A0A14','#62070F','#45040B'],accentTh:'#E2B65E',accentRt:'#E2B65E',accentPct:'#2A5A38',dots:['#E2B65E','#2A5A38','#F3E6C8'],metricColor:'#F3E6C8',descriptorColor:'#E2B65E',subColor:'#F0DFC0',chartTextColor:'#FFFFFF',fillColor:'#E2B65E',barColor:'#E2B65E',barDim:0.45,barHot:'#F3E6C8',heroBorder:'none',heroBg:'linear-gradient(to right, rgba(20,4,4,0.05) 0%, rgba(20,4,4,0.15) 25%, rgba(20,4,4,0.5) 40%, rgba(20,4,4,0.55) 100%), url(/themes/mood-corridor-2.jpg) 21% center / cover no-repeat, #0E0504',figureFont:'serif',figureWeight:500,touch:{sectionFont:'"Playfair Display", Georgia, serif',sectionStyle:{fontStyle:'italic',fontWeight:500,letterSpacing:'0.01em',fontSize:22}}},
  {id:'interstellar',name:'Interstellar',dark:true,paper:'#000000',surface:'#0A0A0A',surfaceAlt:'#141414',border:'#2A2A2A',borderStrong:'#3A3A3A',ink:'#F0F4F8',inkSoft:'#D0D8E0',muted:'#A89F92',mutedSoft:'#6A645C',primary:'#E8A75E',secondary:'#FFFFFF',gradient:['#000000','#000000','#000000'],accentTh:'#E8A75E',accentRt:'#FFFFFF',accentPct:'#FFFFFF',dots:['#FFFFFF','#E8A75E','#FF8C28'],titleColor:'#E8A75E',metricColor:'#FFFFFF',descriptorColor:'#BDB3A5',subColor:'#D8D0C4',chartTextColor:'#000000',fillColor:'#F2C08A',barColor:'#FFFFFF',barDim:0.3,barHot:'#F2C08A',horizon:{src:'/themes/gargantua.png',disk:0.527},figureFont:'bungeeInline',figureWeight:400,touch:{sectionFont:'"Inter", ui-sans-serif, system-ui, sans-serif',sectionStyle:{textTransform:'uppercase',letterSpacing:'0.24em',fontSize:12,fontWeight:500}}},
  {id:'killbill',name:'Kill Bill',dark:false,paper:'#FFD400',surface:'#FFD400',surfaceAlt:'#FFD400',border:'#1A0A05',borderStrong:'#1A0A05',ink:'#1A0A05',inkSoft:'#3A1A0A',muted:'#7A4810',mutedSoft:'#8B5510',primary:'#E10510',secondary:'#1A0A05',gradient:['#FFD400','#FFD400','#FFD400'],accentTh:'#E10510',accentRt:'#E10510',accentPct:'#1A0A05',dots:['#E10510','#1A0A05','#FFD400'],metricColor:'#1A0A05',subColor:'#1A0A05',descriptorColor:'#1A0A05',barColor:'#1A0A05',barDim:0.85,barHot:'#E10510',stripe:'#1A0A05',spatter:'/themes/killbill-spatter.png',figureFont:'anton',figureWeight:400,touch:{sectionFont:'"Anton", Impact, "Arial Black", sans-serif',card:{border:'none',borderTop:'4px solid #667788',borderRadius:0}}},
  {id:'mrfox',name:'Fantastic Mr. Fox',dark:false,paper:'#B8561E',surface:'#B8561E',surfaceAlt:'#A44A18',border:'#5A2E10',borderStrong:'#3A1E0A',ink:'#FFF1D6',inkSoft:'#F5DDB0',muted:'#E8C48A',mutedSoft:'#D9A86A',primary:'#E0892E',secondary:'#F2C14E',gradient:['#B8561E','#B8561E','#B8561E'],accentTh:'#F2C14E',accentRt:'#F2C14E',accentPct:'#3A1E0A',dots:['#F2C14E','#3A1E0A','#FFF1D6'],metricColor:'#FFF1D6',descriptorColor:'#FFD98A',subColor:'#FFF1D6',chartTextColor:'#1A0E05',fillColor:'#F2C14E',barColor:'#3A1E0A',barDim:1,barHot:'#F2C14E',heroBorder:'none',heroBg:'linear-gradient(to bottom, rgba(60,22,6,0) 55%, rgba(60,22,6,0.55) 100%), url(/themes/mrfox-farms.jpg) center 40% / cover no-repeat, #8A3A16',figureFont:'jost',figureWeight:700,touch:{sectionFont:'"Jost", "Futura", "Avenir", sans-serif',sectionStyle:{textTransform:'uppercase',letterSpacing:'0.14em',fontWeight:600}}},
  {id:'space2001',name:'2001: A Space Odyssey',dark:true,paper:'#000000',surface:'#000000',surfaceAlt:'#0A0A0A',border:'#3A3A3A',borderStrong:'#5A5A5A',ink:'#FFFFFF',inkSoft:'#D0D0D0',muted:'#8A8A8A',mutedSoft:'#5A5A5A',primary:'#E0100A',secondary:'#FF6510',gradient:['#000000','#000000','#000000'],accentTh:'#E0100A',accentRt:'#FF6510',accentPct:'#1A4A85',dots:['#E0100A','#FF6510','#FFD428'],metricColor:'#FFFFFF',descriptorColor:'#9A9A9A',subColor:'#C8C8C8',barColor:'#FFFFFF',barDim:0.4,barHot:'#E0100A',eye:'/themes/hal-eye.jpg',eyeBlend:'lighten',figureFont:'jost',figureWeight:500,touch:{sectionFont:'"Jost", "Futura", "Avenir", sans-serif',sectionStyle:{textTransform:'uppercase',letterSpacing:'0.18em',fontSize:13}}},
  {id:'lighthouse',name:'The Lighthouse',dark:false,paper:'#D9D6CE',surface:'#CCC9C1',surfaceAlt:'#B8B5AD',border:'#1A1410',borderStrong:'#1A1410',ink:'#1A1410',inkSoft:'#3A3530',muted:'#5A554F',mutedSoft:'#7A7570',primary:'#E8E4DA',secondary:'#1A1410',gradient:['#D9D6CE','#D9D6CE','#D9D6CE'],accentTh:'#1A1410',accentRt:'#1A1410',accentPct:'#1A1410',dots:['#1A1410','#5A554F','#E8A82A'],chartTextColor:'#1A1410',metricColor:'#F4F2EC',descriptorColor:'#D6D3CC',subColor:'#C9C6BF',fillColor:'#F4F2EC',tickColor:'#FFD98A',barColor:'#E9E6DF',barDim:0.7,barHot:'#FFFFFF',heroBorder:'none',heroBg:'#26272A',scene:{src:'/themes/lighthouse-sea.jpg',ratio:3.5,lamp:[8.85,18.6]},figureFont:'oldserif',figureWeight:400,touch:{sectionFont:'"IM Fell English", "Bodoni Moda", Georgia, serif',sectionStyle:{fontSize:20,letterSpacing:'0.01em'}}},
  {id:'substance',name:'The Substance',dark:false,paper:'#FFFFFF',surface:'#F5F5F0',surfaceAlt:'#EAEAE0',border:'#000000',borderStrong:'#000000',ink:'#000000',inkSoft:'#1A1A1A',muted:'#3A3A3A',mutedSoft:'#5A5A5A',primary:'#7BC828',secondary:'#FFE026',accentTh:'#7BC828',accentRt:'#7BC828',accentPct:'#D8281A',dots:['#7BC828','#FFE026','#D8281A'],gradient:['#FFFFFF','#FFFFFF','#FFFFFF'],metricColor:'#000000',descriptorColor:'#000000',subColor:'#1A1A1A',barColor:'#000000',barDim:0.85,barHot:'#7BC828',heroBorder:'1.5px solid #000000',heroBg:'url(/themes/substance-floor-2.jpg) 34% center / cover no-repeat, #F2F2F0',heroRadius:0,meterRule:true,figureFont:'anton',figureWeight:400,touch:{sectionFont:'"Inter", ui-sans-serif, system-ui, sans-serif',sectionStyle:{textTransform:'uppercase',letterSpacing:'0.22em',fontSize:12,fontWeight:600},card:{border:'none',borderTop:'1px solid #99AABB',borderRadius:0}}},
  {id:'barbie',name:'Barbie',dark:false,paper:'#F5C0D5',surface:'#F0AECA',surfaceAlt:'#EA9CC0',border:'#C8225A',borderStrong:'#8B1A4A',ink:'#8B1A4A',inkSoft:'#A82058',muted:'#B0386A',mutedSoft:'#C8588A',primary:'#E62F7A',secondary:'#8B1A4A',gradient:['#F5C0D5','#F0AECA','#EA9CC0'],accentTh:'#E62F7A',accentRt:'#E62F7A',accentPct:'#8B1A4A',dots:['#E62F7A','#FFE85A','#8FCEEB'],metricColor:'#D0146F',descriptorColor:'#8B1A4A',subColor:'#8B1A4A',barColor:'#E62F7A',barDim:0.65,barHot:'#8B1A4A',frame:'/themes/barbie-frame.jpg',frameSlice:190,frameWidth:64,frameRepeat:'stretch',framePad:'px-[60px] pt-[60px] pb-[56px] md:px-[68px] md:pt-[60px] md:pb-[56px]',figureFont:'jost',figureWeight:700,touch:{card:{borderRadius:14}}}
];
var THEME_BY_ID={};THEMES.forEach(function(t){THEME_BY_ID[t.id]=t});

// ============================================================
// THEME COPY — siteTitle (the page title's pun on the name)/masthead/title/heroLabel/heroSuffix per theme
// {n} = YoY signed integer (e.g. "+18"), {year} = current year, {total} = films count
// fonts: 'sans' (default), 'serif', 'mono', 'impact'
// ============================================================
var FONT_MAP={
  sans:'"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
  serif:'"Playfair Display", Georgia, "Times New Roman", serif',
  mono:'"JetBrains Mono", ui-monospace, "SF Mono", "Courier New", monospace',
  monoX:'"Major Mono Display", "JetBrains Mono", ui-monospace, monospace',
  impact:'"Bebas Neue", "Impact", "Arial Black", "Helvetica Neue", sans-serif',
  anton:'"Anton", "Bebas Neue", Impact, "Arial Black", sans-serif',
  typewriter:'"Special Elite", "American Typewriter", "Courier New", ui-monospace, monospace',
  cinzel:'"Cinzel", Georgia, serif',
  blackletter:'"UnifrakturMaguntia", "Pirata One", Georgia, serif',
  script:'"Yellowtail", "Brush Script MT", cursive',
  handwrite:'"Caveat", "Marker Felt", cursive',
  oldserif:'"IM Fell English", "Bodoni Moda", Georgia, serif',
  block:'"Bungee", "Bebas Neue", Impact, sans-serif',
  japdisplay:'"Dela Gothic One", "Noto Sans JP", sans-serif',
  marker:'"Permanent Marker", "Marker Felt", cursive',
  jost:'"Jost", "Futura", "Avenir", sans-serif',
  cyberpunk:'"Audiowide", "Orbitron", "Bebas Neue", sans-serif',
  artdeco:'"Limelight", "Poiret One", "Playfair Display", serif',
  military:'"Black Ops One", "Bebas Neue", Impact, sans-serif',
  futurist:'"Orbitron", "Audiowide", "Bebas Neue", sans-serif',
  iceberg:'"Iceberg", "Orbitron", "Bebas Neue", sans-serif',
  bungeeInline:'"Bungee Inline", "Bungee", "Bebas Neue", sans-serif'
};
function fontOf(name){return FONT_MAP[name]||FONT_MAP.sans}

// Face for every numeral in the hero — the headline figure and the six supporting ones.
// Deliberately NOT the theme's display font: several themes set that to blackletter,
// script or handwriting, which is unreadable as a number and inconsistent between
// themes. The theme still speaks through the gradient, ornament, dots, colours and the
// label typeface; the figures stay constant so they are always readable. One name here
// restyles all of them.
var FIGURE_FONT='sans';
// A theme whose display face has plain, readable numerals (Cinzel's Roman capitals) may opt in
// with figureFont; every other theme keeps FIGURE_FONT.

var THEME_COPY={
  neutral:{masthead:'\u2014 Issue No. {total} \u00b7 {year} \u2014',title:'A year at the movies',heroLabel:'Films logged',heroSuffix:'{n|more|less} than last year',fonts:{hero:'serif',label:'sans',title:'serif'}},
  matrix:{siteTitle:'The One’s Letterboxd',masthead:'$ ./films --year {year}',title:'> rendering archive...',heroLabel:'Red pills taken',heroSuffix:'{n|more|less} than last year',fonts:{hero:'mono',label:'sans',title:'mono'}},
  amelie:{siteTitle:'Le fabuleux Letterboxd de Babylonian',masthead:'~ Le cinéma fabuleux de ~',title:'Babylonian Poulain',heroLabel:'Petits bonheurs',heroSuffix:'soit {n|de plus|de moins} !',fonts:{hero:'handwrite',label:'sans',title:'handwrite'}},
  lalaland:{siteTitle:'Seb’s Letterboxd (Jazz Only)',masthead:'— City of stars —',title:'a year in pictures',heroLabel:'Dreams chased',heroSuffix:'{n|more|less} than last year',fonts:{hero:'artdeco',label:'sans',title:'artdeco'}},
  budapest:{siteTitle:'Monsieur Gustave’s Letterboxd',masthead:'— ★ —',title:'The Grand Cinema Archive',heroLabel:'Items in the registry',heroSuffix:'— a most extraordinary year, {n|more|less} —',fonts:{hero:'cinzel',label:'serif',title:'cinzel'}},
  mood:{siteTitle:'Room 2046’s Letterboxd',masthead:'— 花樣年華 —',title:'那些逸去的年华 · Those vanished years',heroLabel:'Glances exchanged',heroSuffix:'{n|more|less} than last year',fonts:{hero:'serif',label:'sans',title:'serif'}},
  interstellar:{siteTitle:'TARS’ Letterboxd, 23 Years Late',masthead:'LOG · CYCLE {year}',title:'Do not go gentle',heroLabel:'Light-years traversed',heroSuffix:'{n|more|less} than last year',fonts:{hero:'bungeeInline',label:'sans',title:'bungeeInline'}},
  killbill:{siteTitle:'The Bride’s Letterboxd',masthead:'VOL. IV · {year}',title:"The Bride's catalog",heroLabel:'{period} · Names crossed off',fonts:{hero:'anton',label:'sans',title:'anton'}},
  mrfox:{siteTitle:'Fantastic Mr. Boxd',masthead:'',title:'',heroLabel:'Chickens stolen',heroSuffix:'{n|more|less} than last year',fonts:{hero:'jost',label:'sans',title:'jost'}},
  space2001:{siteTitle:'Space Baby’s Letterboxd',masthead:'DISCOVERY ONE / {year}',title:'The Annual Mission Log',heroLabel:'Monoliths approached',heroSuffix:'{n|more|less} than last mission',fonts:{hero:'jost',label:'jost',title:'jost'}},
  lighthouse:{siteTitle:'The Keeper’s Logbook',masthead:'— LOG · MMXXV —',title:"Why'd ye spill yer beans?",heroLabel:'Watches kept',heroSuffix:'{n|more|less} than last year',fonts:{hero:'oldserif',label:'oldserif',title:'oldserif'}},
  substance:{siteTitle:'Monstro Elisasue’s Letterboxd',masthead:'— THE SUBSTANCE® —',title:'A better version of yourself',heroLabel:'Doses administered',heroSuffix:'{n|more|less} than last year',unit:'units',strip:['The Substance®','Activator · {period}'],fonts:{hero:'anton',label:'sans',title:'serif'}},
  barbie:{siteTitle:'Barbie’s Letterboxd',masthead:'— BARBIELAND · {year} —',title:'Hi Barbie! Hi Babylonian!',heroLabel:'Outfits worn',heroSuffix:'{n|more|less} than last year',fonts:{hero:'script',label:'jost',title:'script'}}
};

// Build the final theme: palette + copy/fonts merged
function fullTheme(id){var t=THEME_BY_ID[id]||THEMES[0];var c=THEME_COPY[id]||{};return Object.assign({},t,{copy:c,fonts:c.fonts||{}})}
// {n|up|down} writes the year-on-year change as words: "17 more", "35 less". No signs: the
// hero is prose, not a ledger. Bare {n} still gives the signed figure.
function applyCopy(s,ctx){if(!s)return'';var v=typeof ctx.d==='number'?ctx.d:parseInt(ctx.n,10);return s.replace(/\{n\|([^|}]*)\|([^}]*)\}/g,function(m,up,down){return isNaN(v)?'':Math.abs(v)+' '+(v<0?down:up)}).replace(/\{n\}/g,ctx.n||'').replace(/\{period\}/g,ctx.period||'').replace(/\{year\}/g,ctx.year||'').replace(/\{total\}/g,ctx.total||'')}

// ============================================================
// THEME ORNAMENTS — small decorative SVG/HTML per theme
// Positioned absolutely within the hero container
// ============================================================
var ThemeOrnament=function(p){var T=p.T;var id=T.id;
  var orn={position:'absolute',pointerEvents:'none',zIndex:0};

  // MATRIX — Japanese kana digit rain (vertical strands of katakana + numbers)
  // Matches the iconic green katakana rain from the films
  if(id==='matrix'){
    var matrixChars='アシオエユカキストナヤラモノ01279';
    var strands=[];
    for(var i=0;i<12;i++){
      var col=[];
      for(var j=0;j<18;j++)col.push(matrixChars.charAt((i*7+j*3)%matrixChars.length));
      strands.push({chars:col.join('\n'),left:(i*8.5)+'%',dur:(5+(i%4)*1.3),delay:-i*0.7});
    }
    return <div style={Object.assign({},orn,{top:0,right:0,bottom:0,width:'55%',opacity:0.42,overflow:'hidden'})}>
      {strands.map(function(s,i){return <div key={i} style={{position:'absolute',top:-50,left:s.left,color:T.primary,fontFamily:FONT_MAP.mono,fontSize:13,letterSpacing:'0.08em',lineHeight:1.15,animation:'matrixfall '+s.dur+'s linear infinite',animationDelay:s.delay+'s',whiteSpace:'pre',textShadow:'0 0 6px '+T.primary+'aa'}}>{s.chars}</div>})}
    </div>;
  }

  // DRIVE — neon strip top, raised to clear "In theaters" text below
  if(id==='drive')return <div style={Object.assign({},orn,{top:-6,left:0,right:0,height:3,background:'linear-gradient(90deg, transparent 0%, '+T.primary+' 30%, '+T.primary+' 70%, transparent 100%)',boxShadow:'0 0 12px '+T.primary+'aa, 0 0 24px '+T.primary+'55'})}/>;

  // INTERSTELLAR — visible grid lines (boosted opacity)
  if(id==='interstellar')return <div style={Object.assign({},orn,{top:0,left:0,right:0,bottom:0,opacity:0.22,backgroundImage:'linear-gradient('+NEUTRAL.muted+' 1px, transparent 1px), linear-gradient(90deg, '+NEUTRAL.muted+' 1px, transparent 1px)',backgroundSize:'40px 40px'})}/>;

  // SHINING (Hotel) — old wallpaper geometric pattern (chevrons), not the carpet
  if(id==='shining_hotel')return <div style={Object.assign({},orn,{top:0,left:0,right:0,bottom:0,opacity:0.08,backgroundImage:'repeating-linear-gradient(90deg, '+NEUTRAL.ink+' 0px, '+NEUTRAL.ink+' 1px, transparent 1px, transparent 18px), repeating-linear-gradient(0deg, '+NEUTRAL.ink+' 0px, '+NEUTRAL.ink+' 1px, transparent 1px, transparent 36px)'})}/>;

  // SPIRITED AWAY — lantern inside hero square (like matrix rain), with the 油 kanji and gentle glow
  if(id==='spirited')return <div style={Object.assign({},orn,{top:0,left:0,right:0,bottom:0,overflow:'hidden'})}>
    <div style={{position:'absolute',top:18,right:'8%',width:64,height:96,opacity:0.75}}>
      <svg viewBox="0 0 64 96" xmlns="http://www.w3.org/2000/svg"><rect x="18" y="8" width="28" height="44" rx="4" fill={T.primary} stroke={NEUTRAL.borderStrong} strokeWidth="1.5"/><line x1="32" y1="0" x2="32" y2="8" stroke={NEUTRAL.borderStrong} strokeWidth="1.5"/><line x1="32" y1="52" x2="32" y2="58" stroke={NEUTRAL.borderStrong} strokeWidth="1.5"/><text x="32" y="36" textAnchor="middle" fontSize="22" fontFamily={FONT_MAP.japdisplay} fill={NEUTRAL.paper} fontWeight="700">油</text></svg>
    </div>
    <div style={{position:'absolute',top:20,right:'8%',width:64,height:64,background:'radial-gradient(circle, '+T.primary+'33 0%, transparent 60%)',animation:'trinitybreathe 5s ease-in-out infinite'}}/>
  </div>;

  // LIGHTHOUSE — beam from the right (lighthouse source off-screen right) widening leftward toward the 142
  // LIGHTHOUSE — beam removed per user request

  // BARBIE — moved inside hero square (subtle hearts/dots)
  if(id==='barbie')return <div style={Object.assign({},orn,{top:0,left:0,right:0,bottom:0,overflow:'hidden'})}>
    <div style={{position:'absolute',top:24,right:'7%',width:80,height:60,opacity:0.65}}>
      <svg viewBox="0 0 80 60" xmlns="http://www.w3.org/2000/svg"><path d="M40,52 C20,38 10,22 22,14 C30,9 36,14 40,20 C44,14 50,9 58,14 C70,22 60,38 40,52 Z" fill={T.primary}/></svg>
    </div>
    <div style={{position:'absolute',top:14,right:'24%',width:8,height:8,borderRadius:'50%',background:T.secondary,opacity:0.7}}/>
    <div style={{position:'absolute',top:40,right:'4%',width:6,height:6,borderRadius:'50%',background:T.primary,opacity:0.5}}/>
    <div style={{position:'absolute',top:80,right:'18%',width:5,height:5,borderRadius:'50%',background:T.secondary,opacity:0.6}}/>
  </div>;

  // OPPENHEIMER — Trinity glow removed per request

  // DTRT — top zigzag stripe (poster yellow/red) + faint diagonal pattern on background
  if(id==='dtrt')return <div style={Object.assign({},orn,{top:0,left:0,right:0,bottom:0,overflow:'hidden'})}>
    <div style={{position:'absolute',inset:0,opacity:0.08,backgroundImage:'repeating-linear-gradient(45deg, '+T.dots[0]+' 0px, '+T.dots[0]+' 6px, transparent 6px, transparent 14px)'}}/>
    <div style={{position:'absolute',top:0,left:0,right:0,height:10,background:'repeating-linear-gradient(45deg, '+T.dots[0]+' 0px, '+T.dots[0]+' 12px, '+T.dots[1]+' 12px, '+T.dots[1]+' 24px)',opacity:0.9}}/>
  </div>;

  return null;
};

// Inject CSS animations once
var ANIM_CSS='@keyframes lhbeam{0%,100%{opacity:0;transform:scaleY(0.35)}45%{opacity:1;transform:scaleY(1)}60%{opacity:0.9;transform:scaleY(0.9)}80%{opacity:0;transform:scaleY(0.4)}}@keyframes lhflare{0%,100%{opacity:0.35;transform:scale(0.6)}50%{opacity:1;transform:scale(1.25)}80%{opacity:0.35;transform:scale(0.6)}}@media (prefers-reduced-motion: reduce){.lh-beam{animation:none!important;opacity:0.5}}@keyframes matrixfall{0%{transform:translateY(-30%)}100%{transform:translateY(140%)}}@keyframes halpulse{0%,100%{opacity:0.85;transform:scale(1)}50%{opacity:1;transform:scale(1.06)}}@keyframes trinitybreathe{0%,100%{opacity:0.6}50%{opacity:1}}'
  +'.lb-link{text-decoration:none;transition:opacity .15s}'
  +'.lb-link:hover{opacity:0.78}';


// hexToRgb / rgbToHex helpers for color manipulation
function hexToRgb(h){var x=h.replace('#','');return{r:parseInt(x.slice(0,2),16),g:parseInt(x.slice(2,4),16),b:parseInt(x.slice(4,6),16)}}
function rgbToHex(r,g,b){var to=function(v){var s=Math.max(0,Math.min(255,Math.round(v))).toString(16);return s.length<2?'0'+s:s};return'#'+to(r)+to(g)+to(b)}
// Blend a color toward another (paper) by factor [0..1]; 0 = original, 1 = paper
function blend(hex,paper,f){var a=hexToRgb(hex),b=hexToRgb(paper);return rgbToHex(a.r+(b.r-a.r)*f,a.g+(b.g-a.g)*f,a.b+(b.b-a.b)*f)}

// ============================================================
// DATA COLOUR SYSTEM — one validated palette for every chart
// ============================================================
// Chart colour is deliberately NOT themed. The themes drive the hero block and
// the UI chrome (pills, borders, hover); data marks use the fixed palette below,
// so a chart means the same thing whichever theme is loaded.
//
// This replaced five independent ad-hoc schemes. Every ramp here was checked with
// the dataviz validator against this dashboard's chart surface (#1C2228) for
// lightness band, chroma floor, colour-blind separation (protan/deutan/tritan)
// and contrast. Re-run it if you change a value — do not eyeball it.
//
// Three jobs, three encodings:
//   VIZ_MARK       table rows / distribution cells -> ONE solid colour
//   VIZ_HEAT       the calendar, where colour is the only encoding -> one hue ramp
//   VIZ_YEARS      which diary year (identity)  -> fixed distinct hues, never cycled
//   VIZ_SERIES     which category (max 3)       -> fixed order, never cycled
//   polarity                                    -> VIZ_GOOD / NEUTRAL.muted / VIZ_MARK

// Data marks are a SINGLE solid colour, not a graded scale. In a ranked table the
// bar's length already encodes the count and the rating is printed beside it, so
// shading by rating restated a number the reader can already see. Letterboxd's own
// orange (#FF8000, hue 53) at 90% intensity. textOn() puts dark ink on it (6.67:1).
var VIZ_MARK='#F18027';
// The one colour for a plain count or score that is neither good nor bad. Green and orange are
// kept for direction only -- above or below average, climbed or fell -- so they always mean that.
var VIZ_DATA='#8A9BB0';

// The calendar is the one place colour is the ONLY encoding — there is no length to
// read — so it keeps a graded ramp, on the same orange hue. Validated as an ordinal
// ramp: monotone lightness, >=0.06 step gaps, light end clear of the surface.
var VIZ_HEAT=['#8A4000','#AE5300','#D46500','#EE7D22','#FF9A56'];

// One line per diary year on the cumulative chart, so colour here answers "which year
// is this" — identity, not magnitude. A single-hue ramp cannot do that job: six years
// spread across any blue ramp left adjacent lines 1.23:1 apart, i.e. indistinguishable.
// Distinct hues in a FIXED order instead, oldest to newest, never cycled. The order is
// itself the colour-blindness safety mechanism, not decoration — reshuffling this list
// fails CVD separation (verified against the validator). Green is deliberately absent:
// it is the UI accent. Validated on the adjacent pairlist, worst pair delta-E 8.4.
// Eight slots covers 2021-2028; a 9th year folds to grey rather than inventing a hue.
var VIZ_YEARS=['#3987E5','#D95926','#199E70','#C98500','#D55181','#9085E9','#008300','#E66767'];

// Categorical identity (monthly spend: subscriptions / tickets / rentals).
// Fixed order, never cycled: a 4th series folds into "Other" rather than
// inventing a hue. These three pass every check on the ALL-PAIRS list (worst
// colour-blind separation 8.6, normal-vision 15.0), so they are safe in any
// arrangement, not only side by side.
var VIZ_SERIES=['#3DC25A','#C4832E','#4E90C4'];

// Positive pole for polarity encodings. VIZ_MARK is the negative pole and NEUTRAL.muted the
// no-change midpoint.
var VIZ_GOOD='#3DC25A';

// Top 50 movement. Orange for a slip here is the same orange the Ratings tab uses for a rating
// that fell -- VIZ_MARK -- which reads as "down" across the site even though that hue is also
// the plain data mark. Every negative pole is now that one orange: the tag comparator, Second
// thoughts, the year-over-year deltas and the Yesmine bias all used to reach for terracotta NEG
// instead, so "worse" had two colours depending on which panel you were looking at.
//
// NEG is therefore no longer a data colour at all. It survives only where something is WRONG
// rather than merely low -- the error boundary, the missing-price warning, the admin modal --
// and it should stay off charts, or the distinction collapses again.
//
// Up and down previously resolved to the same colour, so a rise and a fall were
// indistinguishable at a glance — the arrow glyph was doing all the work.
var MOVE_UP='#3DC25A';    // green  — climbed
var MOVE_DOWN='#F18027';  // orange — slipped
var MOVE_NEW='#4E90C4';   // blue   — new entry

// Readable text for a value sitting on a data mark. The ramps span dark to light,
// so no single fixed ink serves both ends.
function textOn(hex){var c=hexToRgb(hex);var L=(0.2126*c.r+0.7152*c.g+0.0722*c.b)/255;return L>0.45?'#14181C':'#FFFFFF'}





// Stacked series, fixed order.
function seriesColors(){return VIZ_SERIES.slice()}

// Read-only category styling — keeps using fixed colors for tag admin (rarely used, not worth theming)
var CI_BASE={
  platform_paid:{l:'Paid platform'},platform_free:{l:'Free platform'},platform_rental:{l:'Rental'},
  sub_venue:{l:'Sub venue'},indie_venue:{l:'Indie venue'},friend:{l:'Friend'},
  taste:{l:'Taste'},meta:{l:'Meta'},price:{l:'Price'},language:{l:'Language'},hidden:{l:'Hidden'}
};

function getNowYM(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
function pCSVL(l){var f=[],c='',q=false;for(var i=0;i<l.length;i++){var ch=l[i];if(ch==='"'){if(q&&i+1<l.length&&l[i+1]==='"'){c+='"';i++}else q=!q}else if(ch===','&&!q){f.push(c);c=''}else c+=ch}f.push(c);return f}
function fixEnc(s){if(!s)return'';var r=s;try{var P=[['√©','é'],['√®','è'],['√¨','è'],['√ê','ê'],['√†','à'],['√¢','â'],['√Æ','î'],['√ô','ô'],['√ª','û'],['√´','ë'],['√Ø','ï'],['√á','á'],['√ß','ç'],['√±','ñ'],['√ü','ü'],['√Å','Å'],['¬∞','°'],['‚Äì','–'],['‚Äî','—'],['‚Äú','"'],['‚Äù','"'],['‚Äô',"'"],['‚Äò',"'"],['‚Ä¶','…']];for(var i=0;i<P.length;i++){if(r.indexOf(P[i][0])!==-1)r=r.split(P[i][0]).join(P[i][1])}}catch{/* A malformed pair in the table above must not lose the whole string; return it unfixed. */}return r}
function csvToPipe(raw){try{var cl=fixEnc(raw).replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\r/g,'\n');var lines=cl.split('\n').filter(function(l){return l.trim()});if(lines.length<2)return{pipe:'',w:[],e:['No data rows'],count:0};var hdr=pCSVL(lines[0]).map(function(h){return h.trim().replace(/^\uFEFF/,'')});var hi={};hdr.forEach(function(h,i){hi[h]=i;var lc=h.toLowerCase();if(hi[lc]===undefined)hi[lc]=i});var gi=function(c){if(hi[c]!==undefined)return hi[c];var lc=c.toLowerCase();if(hi[lc]!==undefined)return hi[lc];for(var k in hi){if(k.toLowerCase()===lc)return hi[k]}return undefined};var nI=gi('Name'),yI=gi('Year'),wI=gi('Watched Date'),rI=gi('Rating'),rwI=gi('Rewatch'),tI=gi('Tags'),uI=gi('Letterboxd URI');if(nI===undefined||yI===undefined||wI===undefined)return{pipe:'',w:[],e:['Missing columns'],count:0};var ent=[];for(var i=1;i<lines.length;i++){var f=pCSVL(lines[i]);var gf=function(idx){return idx!==undefined&&idx<f.length?(f[idx]||'').trim():''};var nm=gf(nI),yr=gf(yI),wd=gf(wI),rt=gf(rI),rw=gf(rwI),tr=gf(tI),uri=gf(uI);if(!nm||!wd)continue;var tg=tr.split(',').map(function(t){return t.trim().toLowerCase()}).filter(Boolean);ent.push({wd:wd,nm:nm,yr:yr,rt:rt,rw:rw==='Yes'?'R':'',tg:tg.join(','),u:uri})}ent.sort(function(a,b){return a.wd<b.wd?-1:a.wd>b.wd?1:0});return{pipe:ent.map(function(e){return e.wd+'|'+e.nm+'|'+e.yr+'|'+e.rt+'|'+e.rw+'|'+e.tg+'|'+e.u}).join('\n'),w:[],e:[],count:ent.length}}catch(err){return{pipe:'',w:[],e:['Error: '+String(err)],count:0}}}
function parsePipe(raw){if(!raw||!raw.trim())return[];return raw.trim().split('\n').filter(function(l){return l.trim()}).map(function(l){var p=l.split('|');var tags=p[5]?p[5].split(',').map(function(t){return t.trim()}).filter(Boolean):[];var r=p[3]?p[3].trim():'';return{date:p[0],name:p[1],year:parseInt(p[2]),rating:r&&!isNaN(parseFloat(r))?parseFloat(r):null,rewatch:p[4]==='R',tags:tags,uri:(p[6]||'').trim()}}).filter(function(e){return e.tags.indexOf('series')===-1&&e.tags.indexOf('short')===-1})}
// `hidden` is a real classification, not an absence of one. A tag with no category at all
// trips the unclassified banner and the forced "Classify tags" screen, and a tag deleted from
// the registry comes straight back on the next Letterboxd import because the tag still exists
// there. This parks a tag out of every panel while leaving it visible -- and reversible -- in
// the admin list.
// "Female Dir." comes from TMDB, not from a hand-applied tag (Dec 2026). Enrichment stores
// dir_fem: true when at least one director is a woman or non-binary, false when every director is
// a man, null when TMDB has no gender for them. dir_fem_manual is the admin's own answer and wins
// over TMDB: it fills TMDB's gaps (the admin is asked about those) and corrects its mistakes
// (City of God credits only Meirelles). The old Letterboxd tag is ignored.
var DIR_FEM_TAG='dir-fem-nb';
function dirFemOf(m){if(!m)return null;if(m.dir_fem_manual===true||m.dir_fem_manual===false)return m.dir_fem_manual;return m.dir_fem===true||m.dir_fem===false?m.dir_fem:null}
function metaOf(fm,name,year){var k=name+'|||'+year;if(fm[k])return fm[k];var n=name.replace(/[\u2018\u2019\u0060\u00B4]/g,"'")+'|||'+year;return fm[n]||null}
var CATS=['platform_paid','platform_free','platform_rental','sub_venue','indie_venue','friend','taste','meta','price','language','hidden'];
// Category styling — neutral, theme-independent (admin pages only, rarely seen)
var CI={
  platform_paid:{l:'Paid platform'},
  platform_free:{l:'Free platform'},
  platform_rental:{l:'Rental'},
  sub_venue:{l:'Sub venue'},
  indie_venue:{l:'Indie venue'},
  friend:{l:'Friend'},
  taste:{l:'Taste'},
  meta:{l:'Meta'},
  price:{l:'Price'},
  language:{l:'Language'},
  hidden:{l:'Hidden'}
};
// The taste map plots one dot per category: how much you watch it against how much you
// like it. Every set needs a floor, otherwise the chart fills with things seen once whose
// "average rating" is a single opinion. Directors and cast need a higher floor than genres
// because the long tail there is enormous (426 of 585 directors appear exactly once).
// `floor` spells the threshold out in the set's own terms — "anything seen twice or more"
// is wrong for people, and a bare number in the caption told the reader nothing.
var QUAD_SETS=[
  // ownList: this set has no panel further down the tab, so the map shows the films itself.
  {id:'genre',l:'Genres',min:2,floor:'anything seen twice or more',ownList:true},
  {id:'dir',l:'Directors',min:3,floor:'directors with 3 films or more',ownList:true},
  {id:'cast',l:'Cast',min:3,floor:'actors in 3 films or more',ownList:true},
  {id:'friend',l:'Friends',min:3,floor:'companions on 3 films or more',ownList:true,diaryOnly:true},
  {id:'plat',l:'Platforms',min:3,floor:'platforms with 3 films or more',ownList:true,diaryOnly:true},
  {id:'venue',l:'Theaters',min:3,floor:'venues with 3 films or more',ownList:true,diaryOnly:true},
  {id:'country',l:'Countries',min:2,floor:'countries with 2 films or more',ownList:true},
  {id:'decade',l:'Decades',min:1,floor:null}
];
var MS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var MF=['January','February','March','April','May','June','July','August','September','October','November','December'];
var DSUBS=[{id:'rat',name:'Rat+',platforms:['canal','netflix','hbo','paramount'],periods:[{from:'2021-10',to:'',price:40}]},{id:'disney',name:'Disney+',platforms:['disney'],periods:[{from:'2023-01',to:'',price:9}]},{id:'mubi',name:'Mubi',platforms:['mubi'],periods:[{from:'2021-11',to:'',price:11}]},{id:'prime',name:'Prime Video',platforms:['prime'],periods:[{from:'2022-01',to:'',price:7}]},{id:'theater',name:'Pathé/UGC Pass',platforms:['_theater_sub'],periods:[{from:'2023-07',to:'',price:22}]}];
// Title key for matching the same film across files and diary rows. Lives at module scope
// because it is pure and several memos need it before the point it used to be declared —
// as a `var` inside the component it was still undefined when the first of them ran.
function normName(s){return(s||'').replace(/[‘’`´]/g,"'").trim().toLowerCase()}
function getDn(t,reg){var e=reg[t];return(e&&e.dn)?e.dn:t}
function getCat(t,reg){var e=reg[t];return e?e.cat:null}
function isPlatform(cat){return cat==='platform_paid'||cat==='platform_free'||cat==='platform_rental'}
function gP(tags,reg){for(var i=0;i<tags.length;i++){var c=getCat(tags[i],reg);if(isPlatform(c))return getDn(tags[i],reg);if(c==='sub_venue'||c==='indie_venue')return'Theater'}return'Other'}
function gV(tags,reg){for(var i=0;i<tags.length;i++){var c=getCat(tags[i],reg);if(c==='sub_venue'||c==='indie_venue')return tags[i]}return null}
function gC(tags,reg){var r=[];for(var i=0;i<tags.length;i++){if(getCat(tags[i],reg)==='friend')r.push(getDn(tags[i],reg))}return r}
// LANGUAGE TAGS — a film's main language is a tag filed under the 'language' category in the tag
// admin ('french', 'japanese', ...). Its display name is what the Foreign card lists, so 'cantonese'
// can read "Cantonese". A film is foreign when it carries a language tag other than English; English
// films are simply left untagged. (This replaced a single hand-applied 'foreign' tag in Dec 2026.)
//
// A language tag can name a parent ('isan' is a dialect of Thai): the tag stays precise in the diary,
// and every count reads the parent, so Isan films add to Thai rather than splitting it. The parent is
// free text, normally another language tag's display name, and it need not have films of its own.
function langOf(t,reg){var e=reg[t];return(e&&e.parent&&e.parent.trim())?e.parent.trim():getDn(t,reg)}
function isEnglishTag(t,reg){return t==='english'||String(langOf(t,reg)).toLowerCase()==='english'}
function gLangs(tags,reg){var r=[];for(var i=0;i<tags.length;i++){if(getCat(tags[i],reg)==='language'&&!isEnglishTag(tags[i],reg)){var l=langOf(tags[i],reg);if(r.indexOf(l)===-1)r.push(l)}}return r}
function isForeign(e,reg){return gLangs(e.tags,reg).length>0}
function gTP(tags,reg){for(var i=tags.length-1;i>=0;i--){if(getCat(tags[i],reg)==='price')return parseInt(tags[i])/100}return null}
function isSubCovAt(filmDate,subs){var ym=filmDate.slice(0,7);var now=getNowYM();return subs.some(function(s){if(s.platforms.indexOf('_theater_sub')===-1)return false;return s.periods.some(function(p){if(!p.from)return false;var to=p.to||now;return ym>=p.from&&ym<=to})})}
function fY(v,t){if(v==null||isNaN(v))return null;if(t==='abs'){var r=Math.round(v);if(!r)return null;return(r>0?'+':'')+r}if(t==='r'){if(Math.abs(v)<0.005)return null;return(v>0?'+':'')+v.toFixed(2)}if(t==='pp'){var r2=Math.round(v);if(!r2)return null;return(r2>0?'+':'')+r2+'pp'}return null}
function mBt(f,t){var fp=f.split('-').map(Number),tp=t.split('-').map(Number);return Math.max(0,(tp[0]-fp[0])*12+(tp[1]-fp[1])+1)}
function subCostForMonth(ym,subs){var t=0;subs.forEach(function(s){s.periods.forEach(function(p){if(!p.from||!p.price)return;var to=p.to||getNowYM();if(ym>=p.from&&ym<=to)t+=p.price})});return t}
// Minutes as hours and minutes. 115 -> "1h 55m", 60 -> "1h", 45 -> "45m".
function hm(mins){if(!mins||mins<1)return'';var h=Math.floor(mins/60),m=Math.round(mins%60);return h?(m?h+'h '+m+'m':h+'h'):m+'m'}
function agg(arr,kf){var m={};arr.forEach(function(e){var k=kf(e);if(!m[k])m[k]={c:0,s:0,r:0};m[k].c++;if(e.rating!==null){m[k].s+=e.rating;m[k].r++}});return Object.keys(m).map(function(n){var v=m[n];return{name:n,Films:v.c,Avg:v.r?parseFloat((v.s/v.r).toFixed(2)):0}})}
// Like agg, but an entry can belong to several buckets at once — a film has three genres and
// two directors. One aggregator for all six sets on the taste map, so every set on that chart
// is counted the same way from the same film list.
function aggMulti(films,keysOf){
  var m={};
  films.forEach(function(e){keysOf(e).forEach(function(k){if(!k)return;if(!m[k])m[k]={c:0,s:0,r:0};m[k].c++;if(e.rating!==null){m[k].s+=e.rating;m[k].r++}})});
  return Object.keys(m).map(function(n){var v=m[n];return{name:n,Films:v.c,Avg:v.r?parseFloat((v.s/v.r).toFixed(2)):0}}).sort(function(a,b){return b.Films-a.Films});
}
// Only the things that make a COST wrong. The unrated-films list and the sub-venue-premium
// list were inventories rather than problems: a film can simply be unrated, and a price on a
// pass-covered visit is usually a real extra payment, not a mistake.
function calcDQ(all,reg,subs){var nV=[],nS=[],nP=[],nRP=[];all.forEach(function(e){var hTP=e.tags.some(function(t){return isPlatform(getCat(t,reg))&&getDn(t,reg)==='Theater'});var vn=gV(e.tags,reg);if(hTP&&!vn)nV.push(e);if(!hTP&&vn)nS.push(e);if(vn){var isSub=getCat(vn,reg)==='sub_venue';var cov=isSub&&isSubCovAt(e.date,subs);if(isSub&&!cov&&gTP(e.tags,reg)===null)nP.push(e);if(getCat(vn,reg)==='indie_venue'&&gTP(e.tags,reg)===null)nP.push(e)}var isR=e.tags.some(function(t){return getCat(t,reg)==='platform_rental'});if(isR&&gTP(e.tags,reg)===null)nRP.push(e)});return{nV:nV,nS:nS,nP:nP,nRP:nRP}}

// ============================================================
// SHARED VISUAL COMPONENTS — all accept theme T as prop
// ============================================================
var CTooltip=function(p){var T=p.T;if(!p.active||!p.payload||!p.payload.length)return null;return <div style={{background:NEUTRAL.paper,border:'0.5px solid '+NEUTRAL.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11}}><div style={{color:NEUTRAL.ink,fontWeight:500,marginBottom:4}}>{p.label}</div>{p.payload.filter(function(x){return x.value!=null}).map(function(x,i){return <div key={i} style={{color:x.color||NEUTRAL.ink}}>{x.name}: {typeof x.value==='number'?(Number.isInteger(x.value)?x.value:x.value.toFixed(2)):x.value}</div>})}</div>};
var CostTip=function(p){var T=p.T;if(!p.active||!p.payload||!p.payload.length)return null;return <div style={{background:NEUTRAL.paper,border:'0.5px solid '+NEUTRAL.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11}}><div style={{color:NEUTRAL.ink,fontWeight:500,marginBottom:4}}>{p.label}</div>{p.payload.filter(function(x){return x.value!=null&&x.value>0}).map(function(x,i){return <div key={i} style={{color:x.color||NEUTRAL.ink}}>{x.name}: {"\u20AC"}{x.value.toFixed(2)}</div>})}</div>};

// SectionHead — used everywhere instead of plain h3
// A theme's light touch on the rest of the page: shape and type only, never colour. Set from
// THEMES[].touch; SectionHead and every chart card read it.
//   sectionFont  face for section titles      card  style object replacing the card's box
// MATRIX RAIN — falling glyphs drawn on a canvas strip, so the code rain is live but kept to one
// edge of the card instead of running behind the figures. With reduced motion it draws one still
// frame. The strip fills its parent's height and redraws when that changes.
function MatrixRain(p){
  var ref=useRef(null);
  useEffect(function(){
    var cv=ref.current;if(!cv)return;var ctx=cv.getContext('2d');
    var glyphs='アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン0123456789';
    var fs=13,dpr=window.devicePixelRatio||1,cols=0,drops=[],raf=0,last=0,still=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function size(){var r=cv.parentNode.getBoundingClientRect();cv.width=Math.max(1,Math.round(r.width*dpr));cv.height=Math.max(1,Math.round(r.height*dpr));cv.style.width=r.width+'px';cv.style.height=r.height+'px';
      ctx.setTransform(dpr,0,0,dpr,0,0);cols=Math.max(1,Math.floor(r.width/fs));drops=[];for(var i=0;i<cols;i++)drops.push(Math.random()*-r.height/fs);ctx.fillStyle='#000';ctx.fillRect(0,0,r.width,r.height)}
    function frame(h){ctx.fillStyle='rgba(0,0,0,0.09)';ctx.fillRect(0,0,cv.width/dpr,cv.height/dpr);ctx.font=fs+'px "JetBrains Mono", monospace';
      for(var i=0;i<cols;i++){var ch=glyphs.charAt(Math.floor(Math.random()*glyphs.length)),y=drops[i]*fs;
        ctx.fillStyle=Math.random()<0.06?'#D8FFE0':p.color;ctx.fillText(ch,i*fs,y);
        if(y>h&&Math.random()>0.97)drops[i]=0;drops[i]+=1}}
    function tick(t){raf=requestAnimationFrame(tick);if(t-last<55)return;last=t;frame(cv.height/dpr)}
    size();
    if(still){for(var k=0;k<60;k++)frame(cv.height/dpr)}else raf=requestAnimationFrame(tick);
    var ro=window.ResizeObserver?new ResizeObserver(function(){size();if(still)for(var k=0;k<60;k++)frame(cv.height/dpr)}):null;if(ro)ro.observe(cv.parentNode);
    return function(){cancelAnimationFrame(raf);if(ro)ro.disconnect()};
  },[p.color]);
  return <canvas ref={ref} aria-hidden="true" style={{display:'block'}}/>;
}

var TouchCtx=createContext({});
function SectionHead(p){var tc=useContext(TouchCtx);return <div className="flex items-baseline justify-between mb-3 pb-2" style={{borderBottom:'0.5px solid '+NEUTRAL.border}}><div className="text-base" style={Object.assign({color:NEUTRAL.ink,fontWeight:500,letterSpacing:tc.sectionFont?'0.04em':'-0.01em',fontFamily:tc.sectionFont||undefined},tc.sectionStyle)}>{p.title}{p.count!=null&&<span className="ml-2 text-xs font-normal" style={{color:NEUTRAL.muted}}>{p.count}</span>}</div>{p.aside}</div>}

// Stat — Editorial label / large number / optional sub.
// One share in the hero's viewing profile. The four meters sit on one 0-100% scale so they read
// as a profile rather than four unrelated numbers. When a year or range is selected, `base` is the
// all-time share and draws as a tick: the fill against the tick is the comparison, so the card
// never prints two percentages for one figure. The exact baseline is in the hover note.
// Only one meter card at a time: the open one leaves its closer here, and the next to open calls it
// first. Without this, the beat a card waits before closing let two cards overlap.
var closeOpenMeter=null;
// A label too long for its slot: instead of cutting it off with an ellipsis, the overflowing end
// fades out, and hovering (or tapping) glides the text along to show the rest, then it slides
// back. It takes exactly the space the truncated label took. The full text is also the tooltip.
function Glide(p){
  var box=useRef(null),[over,sOver]=useState(0),[d,sD]=useState(0);
  useEffect(function(){var b=box.current;if(!b)return;var m=function(){sOver(Math.max(0,b.scrollWidth-b.clientWidth))};m();
    if(typeof ResizeObserver==='undefined')return;var ro=new ResizeObserver(m);ro.observe(b);return function(){ro.disconnect()}},[p.children]);
  var fade=over>1&&!d?'linear-gradient(to right, #000 calc(100% - 18px), transparent)':null;
  return <span ref={box} className={p.className} title={p.title} onMouseEnter={function(){if(over>1)sD(over)}} onMouseLeave={function(){sD(0)}}
    style={Object.assign({display:'block',overflow:'hidden',whiteSpace:'nowrap',WebkitMaskImage:fade,maskImage:fade},p.style)}>
    <span style={{display:'inline-block',transform:'translateX('+(-d)+'px)',transition:d?'transform '+(0.5+d/70).toFixed(2)+'s linear 0.2s':'transform 0.25s ease-out'}}>{p.children}</span>
  </span>}

function HeroMeter(p){
  var[open,sOpen]=useState(null);
  // The row under the pointer: a row with dialects opens its "incl. ..." line only then, so the card
  // reads as one line per language. Leaving the meter closes after a beat instead of at once, so
  // the pointer can cross the gap onto the card and stay there.
  var[hot,sHot]=useState(null),closeT=useRef(null);
  var keep=function(){if(closeT.current){clearTimeout(closeT.current);closeT.current=null}};
  var shut=useRef(null);shut.current=function(){keep();sOpen(null);sHot(null)};
  var later=function(){keep();closeT.current=setTimeout(function(){shut.current()},140)};
  var mine=useRef(function(){shut.current()}).current;
  useEffect(function(){return function(){keep();if(closeOpenMeter===mine)closeOpenMeter=null}},[mine]);
  var pct=p.total?p.count/p.total*100:0,hasBase=p.base!=null;
  var rows=p.breakdown||[],has=rows.length>0;
  // The card is drawn into document.body at a fixed position: the hero frame clips its overflow
  // (for the theme's background art), so a card positioned inside it would be cut off at its edge.
  var show=function(ev){if(!has)return;if(closeOpenMeter&&closeOpenMeter!==mine)closeOpenMeter();closeOpenMeter=mine;var r=ev.currentTarget.getBoundingClientRect();var w=260;sOpen({x:Math.max(8,Math.min(r.left,window.innerWidth-w-8)),y:r.bottom+8,w:w})};
  useEffect(function(){if(!open)return;var c=function(){sOpen(null)};window.addEventListener('scroll',c,true);return function(){window.removeEventListener('scroll',c,true)}},[open]);
  var top=rows.slice(0,10),rest=rows.slice(10),max=top.length?top[0].n:1;
  var restN=rest.reduce(function(s,r){return s+r.n},0);
  return <div onMouseEnter={function(ev){keep();if(!open)show(ev)}} onMouseLeave={later} onClick={function(ev){if(!open)show(ev)}} style={Object.assign({cursor:has?'help':'default'},p.rule?{borderLeft:'1px solid '+p.cLabel,paddingLeft:12}:null)}>
    <div className="flex items-center gap-1.5" style={{marginBottom:4}}>
      <span style={{fontSize:9.5,letterSpacing:'0.14em',color:p.cLabel,textTransform:'uppercase',fontWeight:500}}>{p.label}</span>
      {/* The pill says "there is more here" before anyone hovers; it lights up while the card is open. */}
      {has&&<span aria-hidden="true" style={{display:'inline-flex',alignItems:'center',justifyContent:'center',width:13,height:13,borderRadius:7,fontSize:8.5,fontWeight:600,fontStyle:'italic',fontFamily:'Georgia, serif',lineHeight:1,
        color:open?textOn(p.cTick||p.cFill):(p.cTick||p.cLabel),background:open?(p.cTick||p.cFill):'transparent',border:'1px solid '+(open?(p.cTick||p.cFill):(p.cTick||p.cLabel)),opacity:open?1:0.75}}>i</span>}
    </div>
    <div style={{fontSize:28,fontWeight:p.figWeight||600,color:p.cMetric,letterSpacing:'-0.02em',lineHeight:1,fontFamily:fontOf(p.figFont||FIGURE_FONT),fontVariantNumeric:'tabular-nums'}}>{p.total?Math.round(pct)+'%':'—'}</div>
    <div style={{position:'relative',height:12,marginTop:8}}>
      <div style={{position:'absolute',left:0,right:0,top:4,height:4,borderRadius:2,background:p.cTrack}}/>
      <div style={{position:'absolute',left:0,top:4,height:4,borderRadius:2,width:pct+'%',background:p.cFill}}/>
      {hasBase&&<div style={{position:'absolute',top:0,height:12,width:2,borderRadius:1,left:'calc('+p.base+'% - 1px)',background:p.cTick||p.cMetric,boxShadow:p.cTick?'0 0 6px '+p.cTick:'none'}}/>}
    </div>
    <div style={{fontSize:10.5,color:p.cSub,marginTop:3,fontVariantNumeric:'tabular-nums'}}>{p.count.toLocaleString()} films</div>
    {open&&createPortal(<div style={{position:'fixed',left:open.x,top:open.y,width:open.w,zIndex:60,background:NEUTRAL.paper,border:'0.5px solid '+NEUTRAL.borderStrong,borderRadius:6,padding:'10px 12px',boxShadow:'0 8px 24px rgba(0,0,0,0.35)',fontFamily:fontOf('sans'),cursor:'default'}} onMouseEnter={keep} onMouseLeave={later}>
      <div style={{fontSize:11,fontWeight:500,color:NEUTRAL.ink}}>{p.title}</div>
      <div style={{fontSize:10.5,color:NEUTRAL.muted,marginTop:2,fontVariantNumeric:'tabular-nums'}}>
        {Math.round(pct)}% of watches{hasBase?<span> {'·'} all-time average {Math.round(p.base)}%</span>:null}
      </div>
      {/* Rows that carry k (rewatches) split their bar: the solid part is the watches inside the
          selected period, the faded rest the other years. With the whole diary selected the two
          are the same, so there is no split and no key. */}
      {p.splitLabel&&<div className="flex items-center gap-3" style={{fontSize:10,color:NEUTRAL.muted,marginTop:6}}>
        <span className="flex items-center gap-1"><span style={{display:'inline-block',width:10,height:4,borderRadius:2,background:p.cFill}}/>{p.splitLabel}</span>
        <span className="flex items-center gap-1"><span style={{display:'inline-block',width:10,height:4,borderRadius:2,background:p.cFill,opacity:0.35}}/>other years</span>
      </div>}
      <div className="space-y-1" style={{marginTop:8}}>
        {top.map(function(r){var o=r.sub&&hot===r.name;return <div key={r.name} onMouseEnter={function(){sHot(r.name)}} onMouseLeave={function(){sHot(null)}} onClick={function(){if(r.sub)sHot(o?null:r.name)}} style={{cursor:r.sub?'pointer':'default'}}><div className="flex items-center gap-2" style={{fontSize:11}}>
          <Glide title={r.name} style={{width:112,flex:'none',color:NEUTRAL.inkSoft}}>{r.name}{r.sub&&<span aria-hidden="true" style={{color:NEUTRAL.mutedSoft,marginLeft:4,fontSize:9}}>{o?'\u25be':'\u25b8'}</span>}</Glide>
          <div className="flex-1 flex" style={{height:4,borderRadius:2,background:NEUTRAL.surfaceAlt,overflow:'hidden'}}>{p.splitLabel&&r.k!=null
            ?[<div key="in" style={{height:4,width:(r.k/max*100)+'%',background:p.cFill}}/>,<div key="out" style={{height:4,width:((r.n-r.k)/max*100)+'%',background:p.cFill,opacity:0.35}}/>]
            :<div style={{height:4,borderRadius:2,width:(r.n/max*100)+'%',background:p.cFill}}/>}</div>
          <div style={{width:p.splitLabel&&r.k!=null?40:24,textAlign:'right',color:NEUTRAL.ink,fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap'}}>{p.splitLabel&&r.k!=null?<span><span style={{color:NEUTRAL.muted}}>{r.k} / </span>{r.n}</span>:r.n}</div>
        </div>
        {o&&<div className="space-y-0.5" style={{fontSize:10.5,color:NEUTRAL.muted,padding:'3px 0 3px 10px',fontVariantNumeric:'tabular-nums'}}>{(function(){var k=r.n-r.sub.reduce(function(t,x){return t+x.n},0);return k>0?[{name:r.name,n:k}].concat(r.sub):r.sub})().map(function(x){return <div key={x.name} className="flex"><span className="flex-1">{x.name}</span><span>{x.n}</span></div>})}</div>}
        </div>})}
      </div>
      {rest.length>0&&<div style={{fontSize:10.5,color:NEUTRAL.muted,marginTop:6}}>+ {rest.length} more {'\u00b7'} {restN} in all</div>}
    </div>,document.body)}
  </div>}

// Every Ratings panel: one card, a title, at most one line of caption (kicker is optional). Keeping them identical is what lets the page read as one piece.
function Panel(p){var tc=useContext(TouchCtx);return <div className="p-4" style={Object.assign({border:'0.5px solid '+NEUTRAL.border,borderRadius:4},tc.card)}>
  {p.kicker&&<div style={{fontSize:9,letterSpacing:'0.15em',textTransform:'uppercase',color:NEUTRAL.muted,marginBottom:4}}>{p.kicker}</div>}
  <SectionHead title={p.title} count={p.count} aside={p.aside}/>
  {p.caption&&<div className="text-xs mb-3" style={{color:NEUTRAL.muted}}>{p.caption}</div>}
  {p.children}
</div>}
function Stat(p){var T=p.T;var yoyColor=p.yoy?(p.yoy.charAt(0)==='+'?T.primary:p.yoy.charAt(0)==='-'?VIZ_MARK:NEUTRAL.muted):NEUTRAL.muted;return <div className="px-4 py-3" style={{borderRight:p.noBorder?'none':'0.5px solid '+NEUTRAL.border}}><div className="mb-1.5" style={{fontSize:9,letterSpacing:'0.15em',color:NEUTRAL.muted,textTransform:'uppercase'}}>{p.label}</div><div style={{fontSize:p.large?28:20,fontWeight:500,lineHeight:1,color:p.color||NEUTRAL.ink}}>{p.value}</div>{(p.sub||p.yoy)&&<div className="mt-1.5 flex items-baseline gap-2">{p.sub&&<span style={{fontSize:11,color:NEUTRAL.muted}}>{p.sub}</span>}{p.yoy&&<span style={{fontSize:11,color:yoyColor,fontWeight:500}}>{p.yoy}</span>}</div>}</div>}



// Every selection on the site opens its films through this: a calendar cell, a rating bar, a
// dot on the map, a decade, a tag. It used to expand INLINE beneath the panel, which pushed
// everything under it down the page and, for a chart low on a long tab, opened below the fold —
// you clicked and nothing appeared to happen. As a modal the list arrives where the eye already
// is, and dismissing it leaves the layout exactly as it was.
//
// Rewriting the component was enough; all five call sites pass the same props and needed no
// change.
function FilmList(p){
  var open=!!(p.films&&p.films.length);
  // onClose is an inline function at every call site, so a new one arrives each render. Held in
  // a ref, the listener effect can depend on `open` alone rather than rebinding continuously.
  var closeRef=useRef(p.onClose);closeRef.current=p.onClose;
  useEffect(function(){
    if(!open)return;
    var h=function(e){if(e.key==='Escape')closeRef.current()};
    window.addEventListener('keydown',h);
    return function(){window.removeEventListener('keydown',h)};
  },[open]);
  if(!open)return null;
  return <div onClick={p.onClose} style={{cursor:'pointer',position:'fixed',inset:0,background:'rgba(0,0,0,0.62)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:60,padding:'40px 20px'}}>
    <div onClick={function(e){e.stopPropagation()}} style={{cursor:'default',background:NEUTRAL.surface,border:'1px solid '+NEUTRAL.borderStrong,borderRadius:6,width:'100%',maxWidth:560,maxHeight:'80vh',display:'flex',flexDirection:'column',boxShadow:'0 24px 64px rgba(0,0,0,0.5)'}}>
      <div className="flex justify-between items-baseline px-4 py-3" style={{borderBottom:'0.5px solid '+NEUTRAL.border,flex:'0 0 auto'}}>
        <div className="text-sm" style={{color:NEUTRAL.ink,fontWeight:500}}>{p.title} <span style={{color:NEUTRAL.muted,fontWeight:400}}>({p.films.length})</span></div>
        <button onClick={p.onClose} className="text-xs px-2 py-0.5" style={{color:NEUTRAL.muted,background:NEUTRAL.surfaceAlt,border:'none',borderRadius:4,cursor:'pointer'}} title="Close — or press Escape">{'\u2715'}</button>
      </div>
      <div className="px-4 py-1" style={{overflowY:'auto'}}>
        {p.films.map(function(f,i2){return <div key={i2} className="text-xs py-1.5 flex justify-between" style={{borderBottom:'0.5px solid '+NEUTRAL.border}}><Glide className="mr-2" title={f.name+' ('+f.year+')'} style={{color:NEUTRAL.inkSoft}}>{f.name} <span style={{color:NEUTRAL.muted}}>({f.year})</span>{f.rating!==null&&<span className="ml-1" style={{color:NEUTRAL.ink}}>{f.rating}{'\u2605'}</span>}</Glide><span className="whitespace-nowrap" style={{color:NEUTRAL.muted}}>{f.date}</span></div>})}
      </div>
    </div>
  </div>;
}

// Adding or editing one subscription period. A dialog rather than inline fields, because the
// inline version asked you to type into <input type="month">, which shows the browser's locale
// format ("septembre 2023" here) while storing YYYY-MM -- so there was no way to tell what it
// wanted. Month and year are chosen from lists instead; nothing is typed except the price.
//
// It is also the one place in this editor where an explicit Save is honest. Everywhere else edits
// write as you type, so a Save button would imply drafts that do not exist. A dialog genuinely
// holds a draft until you commit it.
function PeriodDialog(p){
  var d=p.draft;
  var closeRef=useRef(p.onCancel);closeRef.current=p.onCancel;
  useEffect(function(){
    if(!d)return;
    var h=function(e){if(e.key==='Escape')closeRef.current()};
    window.addEventListener('keydown',h);
    return function(){window.removeEventListener('keydown',h)};
  },[d]);
  if(!d)return null;
  var sel={background:NEUTRAL.surfaceAlt,border:'0.5px solid '+NEUTRAL.borderStrong,borderRadius:4,color:NEUTRAL.ink,padding:'4px 6px',fontSize:12};
  var set=function(k,v){var n=Object.assign({},d);n[k]=v;p.onChange(n)};
  // A period with no start or no price is silently ignored by subCostForMonth, and an end before
  // its start can never match a month. Blocking all three here is why the read-only list below no
  // longer needs to warn about them.
  var bad=null;
  if(!d.fromY||!d.fromM)bad='Choose the month it started.';
  // Zero is allowed -- a free trial is a period with no cost -- but blank is not, so that a price
  // is a decision rather than an omission.
  else if(String(d.price).trim()===''||isNaN(Number(d.price))||Number(d.price)<0)bad='Enter the monthly price, or 0 for a free trial.';
  else if(!d.ongoing&&(!d.toY||!d.toM))bad='Choose the month it ended, or mark it as still running.';
  else if(!d.ongoing&&(d.toY+'-'+d.toM)<(d.fromY+'-'+d.fromM))bad='The end month is before the start month.';
  var row=function(label,body){return <div className="flex gap-2 items-center mb-2"><div className="text-xs" style={{color:NEUTRAL.muted,width:64,flex:'0 0 auto'}}>{label}</div>{body}</div>};
  var months=MF.map(function(nm,idx){return <option key={idx} value={String(idx+1).padStart(2,'0')}>{nm}</option>});
  var years=p.years.map(function(y){return <option key={y} value={String(y)}>{y}</option>});
  return <div onClick={p.onCancel} style={{cursor:'pointer',position:'fixed',inset:0,background:'rgba(0,0,0,0.62)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:70,padding:'40px 20px'}}>
    <div onClick={function(e){e.stopPropagation()}} style={{cursor:'default',background:NEUTRAL.surface,border:'1px solid '+NEUTRAL.borderStrong,borderRadius:6,width:'100%',maxWidth:380,padding:16,boxShadow:'0 24px 64px rgba(0,0,0,0.5)'}}>
      <div className="text-sm mb-3" style={{color:NEUTRAL.ink,fontWeight:500}}>{d.index===null?'Add a period':'Edit this period'}<span style={{color:NEUTRAL.muted,fontWeight:400}}> {'\u00b7'} {d.subName}</span></div>
      {row('Started',<span className="flex gap-1"><select style={sel} value={d.fromM} onChange={function(e){set('fromM',e.target.value)}}><option value="">Month</option>{months}</select><select style={sel} value={d.fromY} onChange={function(e){set('fromY',e.target.value)}}><option value="">Year</option>{years}</select></span>)}
      {row('Ended',<span className="flex gap-1 items-center flex-wrap">
        <label className="flex gap-1 items-center text-xs" style={{color:NEUTRAL.inkSoft,cursor:'pointer'}}>
          <input type="checkbox" checked={!!d.ongoing} onChange={function(e){set('ongoing',e.target.checked)}} style={{accentColor:NEUTRAL.ink}}/> still running
        </label>
        {!d.ongoing&&<span className="flex gap-1"><select style={sel} value={d.toM} onChange={function(e){set('toM',e.target.value)}}><option value="">Month</option>{months}</select><select style={sel} value={d.toY} onChange={function(e){set('toY',e.target.value)}}><option value="">Year</option>{years}</select></span>}
      </span>)}
      {row('Price',<span className="flex gap-1 items-center"><span className="text-xs" style={{color:NEUTRAL.mutedSoft}}>{'\u20ac'}</span><input type="number" step="0.01" min="0" style={Object.assign({},sel,{width:88})} value={d.price} onChange={function(e){set('price',e.target.value)}}/><span className="text-xs" style={{color:NEUTRAL.mutedSoft}}>a month</span></span>)}
      <div className="text-xs mt-2" style={{color:bad?VIZ_MARK:NEUTRAL.mutedSoft,minHeight:16}}>{bad||'Saved as: '+p.preview(d)}</div>
      <div className="flex gap-2 justify-end mt-3">
        <button onClick={p.onCancel} style={{background:'transparent',border:'0.5px solid '+NEUTRAL.borderStrong,borderRadius:4,color:NEUTRAL.inkSoft,padding:'5px 12px',fontSize:12,cursor:'pointer'}}>Cancel</button>
        <button onClick={function(){if(!bad)p.onSave(d)}} disabled={!!bad} style={{background:bad?NEUTRAL.surfaceAlt:VIZ_GOOD,border:'0.5px solid '+(bad?NEUTRAL.borderStrong:VIZ_GOOD),borderRadius:4,color:bad?NEUTRAL.mutedSoft:NEUTRAL.paper,padding:'5px 14px',fontSize:12,fontWeight:500}}>Save</button>
      </div>
    </div>
  </div>;
}

// A month's spend, split by what took the money, with each platform's films under it. FilmList
// answers "which films"; this answers "which films, and what did each platform cost" — the same
// modal shell so both dismiss identically (backdrop, close button, Escape).
function CostBreakdown(p){
  var open=!!p.data;
  var closeRef=useRef(p.onClose);closeRef.current=p.onClose;
  useEffect(function(){
    if(!open)return;
    var h=function(e){if(e.key==='Escape')closeRef.current()};
    window.addEventListener('keydown',h);
    return function(){window.removeEventListener('keydown',h)};
  },[open]);
  if(!open)return null;
  var d=p.data;
  return <div onClick={p.onClose} style={{cursor:'pointer',position:'fixed',inset:0,background:'rgba(0,0,0,0.62)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:60,padding:'40px 20px'}}>
    <div onClick={function(e){e.stopPropagation()}} style={{cursor:'default',background:NEUTRAL.surface,border:'1px solid '+NEUTRAL.borderStrong,borderRadius:6,width:'100%',maxWidth:620,maxHeight:'80vh',display:'flex',flexDirection:'column',boxShadow:'0 24px 64px rgba(0,0,0,0.5)'}}>
      <div className="flex justify-between items-baseline px-4 py-3" style={{borderBottom:'0.5px solid '+NEUTRAL.border,flex:'0 0 auto'}}>
        <div className="text-sm" style={{color:NEUTRAL.ink,fontWeight:500}}>{d.label} <span style={{color:NEUTRAL.muted,fontWeight:400}}>{'\u20ac'}{d.total.toFixed(2)}</span></div>
        <button onClick={p.onClose} className="text-xs px-2 py-0.5" style={{color:NEUTRAL.muted,background:NEUTRAL.surfaceAlt,border:'none',borderRadius:4,cursor:'pointer'}} title="Close — or press Escape">{'\u2715'}</button>
      </div>
      <div className="px-4 py-2" style={{overflowY:'auto'}}>
        {d.groups.length===0&&<div className="text-xs py-3" style={{color:NEUTRAL.muted}}>Nothing was spent this month.</div>}
        {d.groups.map(function(g,gi){return <div key={gi} className="mb-3">
          <div className="flex justify-between items-baseline pb-1" style={{borderBottom:'0.5px solid '+NEUTRAL.borderStrong}}>
            <Glide className="text-xs mr-2" title={g.label} style={{color:NEUTRAL.ink,fontWeight:500}}>{g.label}
              <span className="ml-1.5" style={{color:NEUTRAL.mutedSoft,fontWeight:400,fontSize:9.5,letterSpacing:'0.1em',textTransform:'uppercase'}}>{g.kind}</span>
            </Glide>
            <div className="text-xs whitespace-nowrap font-mono" style={{color:NEUTRAL.ink}}>{'\u20ac'}{g.amount.toFixed(2)}</div>
          </div>
          <div className="text-xs pt-0.5 pb-1" style={{color:NEUTRAL.mutedSoft}}>{g.note}</div>
          {g.films.map(function(f,fi){return <div key={fi} className="text-xs py-1 flex justify-between" style={{borderBottom:'0.5px solid '+NEUTRAL.border}}>
            <Glide className="mr-2" title={f.name+' ('+f.year+')'} style={{color:NEUTRAL.inkSoft}}>{f.name} <span style={{color:NEUTRAL.muted}}>({f.year})</span>{f.rating!==null&&f.rating!==undefined&&<span className="ml-1" style={{color:NEUTRAL.ink}}>{f.rating}{'\u2605'}</span>}</Glide>
            <span className="whitespace-nowrap" style={{color:NEUTRAL.muted}}>{f.date}</span>
          </div>})}
        </div>})}
      </div>
    </div>
  </div>;
}

// Profile picture. Drop the file at public/avatar.jpg and it appears; leave it out and
// this renders nothing at all. Served from public/ rather than hotlinked from
// Letterboxd's CDN so it cannot break when they reorganise their storage.
var AVATAR_SRC='/Avatar.jpg';
function Avatar(p){
  var[ok,sOk]=useState(true);
  if(!ok||!p.src)return null;
  return <img src={p.src} alt="" width={p.size} height={p.size} onError={function(){sOk(false)}}
    style={{width:p.size,height:p.size,borderRadius:'50%',objectFit:'cover',flex:'0 0 auto',
            border:'1.5px solid '+(p.ring||NEUTRAL.borderStrong),background:NEUTRAL.surfaceAlt}}/>;
}

// Poster — 772 of 777 metadata rows carry a TMDB thumbnail (w92) that nothing rendered
// until now. Small and lazy-loaded on purpose: this is for recognising a title at a
// glance, not decoration. Falls back to an empty slot so rows never jump height.
// TMDB serves posters at fixed widths and the enrich script stored the smallest, w92 — 92px
// wide. In the Top 50 wall that fills a ~94px slot, which is 188 device pixels on a retina
// screen, so every poster was being upscaled twofold and looked it. Rewriting the size segment
// here rather than in the database means all 777 stored rows sharpen at once, with no re-import,
// and each slot asks for the size it actually needs instead of one size for every use.
function tmdbSize(url,cssWidth){
  if(!url)return url;
  var need=cssWidth*2;
  var size=need<=92?'w92':need<=185?'w185':need<=342?'w342':'w500';
  return url.replace(/\/t\/p\/w\d+\//,'/t/p/'+size+'/');
}
function Poster(p){
  var w=p.w||24,h=Math.round(w*1.5);
  // fill mode has no fixed width; the wall runs about 94px on desktop and wider on a phone.
  var src=tmdbSize(p.meta&&p.meta.poster,p.fill?120:w);
  // fill: take the width of the parent and hold 2:3, for grids where a fixed pixel width would
  // leave the cell wider than the image -- anything positioned against the cell's edges then
  // lands in the gutter instead of on the poster.
  var base=p.fill
    ? {width:'100%',aspectRatio:'2 / 3',display:'block',borderRadius:6,background:NEUTRAL.surfaceAlt}
    : {width:w,height:h,borderRadius:3,flex:'0 0 auto',background:NEUTRAL.surfaceAlt};
  if(!src)return <div style={base}/>;
  return <img src={src} alt="" loading="lazy" {...(p.fill?{}:{width:w,height:h})} style={Object.assign({},base,{objectFit:'cover'})}/>;
}

// A rating as stars, half included: 4.5 -> ★★★★½. Text rather than icons so it takes the
// theme's colour and font like any other figure.
function starStr(r){if(r==null)return'';var f=Math.floor(r);return '★'.repeat(f)+(r-f>=0.5?'½':'')}

// A row of poster cards: the Overview's "what" beside the hero's "how much". Fixed-width cards
// in a row that scrolls sideways when it outgrows the page, so a year with eleven five-star
// films shows all eleven rather than cutting at an arbitrary eight.
function PosterRow(p){
  var w=p.w||104;
  return <div className="flex gap-3 overflow-x-auto pb-2" style={{scrollbarWidth:'thin'}}>
    {p.films.map(function(f,i){var Card=f.href?'a':'div';return <Card key={i} className={f.href?'lb-link':undefined} {...(f.href?{href:f.href,target:'_blank',rel:'noopener noreferrer'}:{})} style={{flex:'0 0 auto',width:w,display:'block',color:'inherit',textDecoration:'none'}} title={f.name+' ('+f.year+')'+(f.note?' · '+f.note:'')+(f.href?' · open on Letterboxd':'')}>
      <div style={{position:'relative'}}>
        <Poster meta={f.meta} fill={true}/>
        {f.badge!=null&&<div style={{position:'absolute',top:6,left:6,minWidth:20,height:20,padding:'0 5px',borderRadius:10,background:'rgba(0,0,0,0.72)',color:'#fff',fontSize:10.5,fontWeight:600,display:'flex',alignItems:'center',justifyContent:'center',fontVariantNumeric:'tabular-nums'}}>{f.badge}</div>}
      </div>
      <div style={{fontSize:11.5,color:NEUTRAL.ink,marginTop:6,lineHeight:1.3,overflow:'hidden',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical'}}>{f.name}</div>
      <div className="flex items-baseline justify-between gap-1" style={{marginTop:2,fontSize:10.5}}>
        <span style={{color:p.accent,letterSpacing:'0.04em'}}>{starStr(f.rating)}</span>
        {f.sub&&<span style={{color:NEUTRAL.muted,whiteSpace:'nowrap'}}>{f.sub}</span>}
      </div>
    </Card>})}
  </div>}

// DQPanel — Data Quality (all colors derived from theme primary via blend)
function DQPanel(p){var T=p.T;var d=p.data;if(!d)return null;var c1=T.primary,c2=NEUTRAL.inkSoft;return <div className="p-4" style={{background:NEUTRAL.surface,border:'0.5px solid '+NEUTRAL.border,borderRadius:4}}><SectionHead T={T} title="Data quality"/><div className="space-y-3">{d.nP.length>0&&<div><div className="text-xs mb-1" style={{color:c1}}>Non-sub venue, no price: {d.nP.length}</div><div className="ml-4 max-h-32 overflow-y-auto">{d.nP.map(function(e,i){return <div key={i} className="text-xs" style={{color:NEUTRAL.muted}}>{e.name} ({e.date})</div>})}</div></div>}{d.nRP.length>0&&<div><div className="text-xs mb-1" style={{color:c1}}>Rental, no price: {d.nRP.length}</div><div className="ml-4 max-h-32 overflow-y-auto">{d.nRP.map(function(e,i){return <div key={i} className="text-xs" style={{color:NEUTRAL.muted}}>{e.name} ({e.date})</div>})}</div></div>}{d.nV.length>0&&<div><div className="text-xs mb-1" style={{color:c2}}>Theater tag, no venue: {d.nV.length}</div><div className="ml-4 max-h-32 overflow-y-auto">{d.nV.map(function(e,i){return <div key={i} className="text-xs" style={{color:NEUTRAL.muted}}>{e.name} ({e.date})</div>})}</div></div>}{d.nS.length>0&&<div><div className="text-xs mb-1" style={{color:c2}}>Venue tag, no theater: {d.nS.length}</div><div className="ml-4 max-h-32 overflow-y-auto">{d.nS.map(function(e,i){return <div key={i} className="text-xs" style={{color:NEUTRAL.muted}}>{e.name} ({e.date})</div>})}</div></div>}{d.nV.length===0&&d.nS.length===0&&d.nP.length===0&&d.nRP.length===0&&<div className="text-xs" style={{color:T.primary}}>No pricing issues</div>}</div></div>}

function parseRatings(raw){try{var cl=fixEnc(raw).replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\r/g,"\n");var lines=cl.split("\n").filter(function(l){return l.trim()});if(lines.length<2)return[];var hdr=pCSVL(lines[0]).map(function(h){return h.trim()});var hi={};hdr.forEach(function(h,i){hi[h]=i});var res=[];for(var i=1;i<lines.length;i++){var flds=pCSVL(lines[i]);var dt=(flds[hi["Date"]]||"").trim();var nm=(flds[hi["Name"]]||"").trim();var yr=parseInt((flds[hi["Year"]]||"").trim());var rt=parseFloat((flds[hi["Rating"]]||"").trim());if(nm&&yr&&!isNaN(rt))res.push({date:dt,name:nm,year:yr,rating:rt})}return res}catch{/* One bad export yields no rows rather than a blank dashboard. */return[]}}
function parseTop50(raw){try{var cl=fixEnc(raw).replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\r/g,"\n");var lines=cl.split("\n").filter(function(l){return l.trim()});var si=-1;for(var i=0;i<lines.length;i++){if(lines[i].indexOf("Position")!==-1){si=i;break}}if(si===-1)return[];var hdr=pCSVL(lines[si]).map(function(h){return h.trim()});var hi={};hdr.forEach(function(h,i){hi[h]=i});var res=[];for(var k=si+1;k<lines.length;k++){var flds=pCSVL(lines[k]);var pos=parseInt((flds[hi["Position"]]||"").trim());var nm=(flds[hi["Name"]]||"").trim();var yr=parseInt((flds[hi["Year"]]||"").trim());if(nm&&yr&&!isNaN(pos))res.push({pos:pos,name:nm,year:yr})}return res}catch{/* One bad export yields no rows rather than a blank dashboard. */return[]}}
function parseWatchlist(raw){try{var cl=fixEnc(raw).replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\r/g,"\n");var lines=cl.split("\n").filter(function(l){return l.trim()});if(lines.length<2)return[];var hdr=pCSVL(lines[0]).map(function(h){return h.trim()});var hi={};hdr.forEach(function(h,i){hi[h]=i});var res=[];for(var i=1;i<lines.length;i++){var flds=pCSVL(lines[i]);var dt=(flds[hi["Date"]]||"").trim();var nm=(flds[hi["Name"]]||"").trim();var yr=parseInt((flds[hi["Year"]]||"").trim());var uri=(flds[hi["Letterboxd URI"]]||"").trim();if(nm&&yr)res.push({date:dt,name:nm,year:yr,uri:uri})}return res}catch{/* One bad export yields no rows rather than a blank dashboard. */return[]}}
function parseReviews(raw){try{var cl=fixEnc(raw).replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\r/g,"\n");var lines=cl.split("\n");if(lines.length<2)return[];var hdr=pCSVL(lines[0]).map(function(h){return h.trim()});var hi={};hdr.forEach(function(h,i){hi[h]=i});var res=[];var buf=[];for(var i=1;i<lines.length;i++){buf.push(lines[i]);var joined=buf.join("\n");var flds=pCSVL(joined);if(flds.length>=hdr.length){var nm=(flds[hi["Name"]]||"").trim();var yr=parseInt((flds[hi["Year"]]||"").trim());var rv=(flds[hi["Review"]]||"").trim();var tg=(flds[hi["Tags"]]||"").trim().toLowerCase();var rt=(flds[hi["Rating"]]||"").trim();if(nm&&tg.indexOf("yesmine")!==-1){var cleaned=rv.replace(/\u2019/g,"'").replace(/\u2018/g,"'");var yMatch=cleaned.match(/Y.s\s*rating\s*[:=]\s*([\d.]+|sleep|memory)\/5/i);if(yMatch){var yVal=yMatch[1];var yNum=parseFloat(yVal);res.push({name:nm,year:yr,yRating:isNaN(yNum)?yVal:yNum,myRating:rt?parseFloat(rt):null})}}buf=[]}}return res}catch{/* One bad export yields no rows rather than a blank dashboard. */return[]}}

// A render error anywhere in a tab used to blank the entire page — React unmounts
// the whole tree and you get a white screen with the reason only in the console.
// This catches it, keeps the rest of the app usable, and puts the message on screen.
class TabErrorBoundary extends Component{
  constructor(props){super(props);this.state={err:null}}
  static getDerivedStateFromError(err){return{err:err}}
  componentDidCatch(err,info){console.error('Dashboard render error:',err,info)}
  render(){
    if(!this.state.err)return this.props.children;
    var e=this.state.err;
    return <div className="p-4" style={{background:NEUTRAL.surface,border:'0.5px solid '+NEG,borderRadius:4}}>
      <div style={{fontSize:13,fontWeight:500,color:NEUTRAL.ink,marginBottom:4}}>This section failed to render.</div>
      <div style={{fontSize:11,color:NEUTRAL.muted,marginBottom:10}}>The rest of the dashboard still works — switch tabs to carry on. Details below.</div>
      <pre style={{fontSize:11,color:NEG,whiteSpace:'pre-wrap',margin:0}}>{String(e&&e.message||e)}</pre>
      <pre style={{fontSize:10,color:NEUTRAL.mutedSoft,whiteSpace:'pre-wrap',marginTop:8,maxHeight:220,overflow:'auto'}}>{String(e&&e.stack||'').slice(0,1500)}</pre>
      <button onClick={function(){this.setState({err:null})}.bind(this)} className="text-xs mt-3 px-2 py-1"
        style={{color:NEUTRAL.inkSoft,background:'transparent',border:'0.5px solid '+NEUTRAL.borderStrong,borderRadius:4,cursor:'pointer'}}>Try again</button>
    </div>;
  }
}

export default function Dashboard(){
  var[loading,sLoading]=useState(true);var[pd,sPd]=useState('');var[subscriptions,sSubscriptions]=useState(DSUBS);var[reg,sReg]=useState({});
  var[sI,sSI]=useState(false);var[csv,sCsv]=useState('');var[iR,sIR]=useState(null);
  var[tab,sTab]=useState('overview');var[yr,sYr]=useState('All');var[iRW,sIRW]=useState(true);
  var[sR,sSR]=useState(null);var[sP,sSP]=useState(null);var[sVe,sSVe]=useState(null);var[sCo,sSCo]=useState(null);var[sDe,sSDe]=useState(null);var[sTg,sSTg]=useState(null);var[sDir,sSDir]=useState(null);var[ySort,sYSort]=useState("dateNew");var[sGenre,sSGenre]=useState(null);var[sCountry,sSCountry]=useState(null);var[sCast,sSCast]=useState(null);
  var[selHM,sSelHM]=useState(null);var[hovM,sHovM]=useState(null);var[pipeAt,sPipeAt]=useState(null);
  var[quadSet,sQuadSet]=useState('genre');var[pop,sPop]=useState('logged');var[quadQ,sQuadQ]=useState('');var[revOpen,sRevOpen]=useState(false);var[ratSec,sRatSec]=useState('taste');var[heartDir,sHeartDir]=useState('all');
  var[tagSearch,sTagSearch]=useState('');var[tagSel,sTagSel]=useState({});var[bulkCat,sBulkCat]=useState('');
  var[costEs,sCostEs]=useState(null);var[showNoPrice,sShowNoPrice]=useState(false);var[topAsList,sTopAsList]=useState(false);var[costYr,sCostYr]=useState('All');var[dateFrom,sDateFrom]=useState('');var[dateTo,sDateTo]=useState('');
  var[isAdmin,sIsAdmin]=useState(false);var[showPwModal,sShowPwModal]=useState(false);var[pwEmail,sPwEmail]=useState('');var[pwInput,sPwInput]=useState('');var[pwErr,sPwErr]=useState('');var[pwBusy,sPwBusy]=useState(false);
  var[showSubs,sShowSubs]=useState(false);var[drill,sDrill]=useState(null);var[costDrill,sCostDrill]=useState(null);var[rankMode,sRankMode]=useState('sub');
  var[filmMeta,sFilmMeta]=useState({});var[yRatings,sYRatings]=useState({});var[allRatings,sAllRatings]=useState([]);var[top50s,sTop50s]=useState([]);var[yearBest,sYearBest]=useState({});
  // Theme system: randomly pick at mount, persist in localStorage, avoid immediate repeat
  var[themeId,sThemeId]=useState(function(){try{var saved=localStorage.getItem('dashboard_theme_explicit');if(saved&&THEMES.find(function(t){return t.id===saved}))return saved;return 'neutral'}catch{/* Private mode denies localStorage; fall back to the default theme. */return 'neutral'}});
  var[showPicker,sShowPicker]=useState(false);
  var T=fullTheme(themeId);
  // Resolved colors with fallback: metricColor for big numbers, descriptorColor for "In theaters" labels, subColor for percentages
  var heroMetricC=T.metricColor||T.primary;
  var heroDescriptorC=T.descriptorColor||T.muted;
  // Where a scene photo's lamp lands in the hero card (see THE SCENE): the photo covers the card
  // anchored bottom-left, so it is drawn max(card width, card height x ratio) wide.
  var sceneLamp=T.scene?{x:'calc(max(100cqw, '+(100*T.scene.ratio).toFixed(2)+'cqh) * '+(T.scene.lamp[0]/100)+')',
    y:'calc(100cqh - max(100cqh, '+(100/T.scene.ratio).toFixed(2)+'cqw) * '+(1-T.scene.lamp[1]/100).toFixed(4)+')'}:null;
  var heroSubC=T.subColor||T.secondary||T.primary;
  // N = neutral editorial palette + T.primary as accent + chartTextColor (so shared components can use it for text on theme-colored bars)
  var touch=T.touch||{};
  var cardSt=Object.assign({border:'0.5px solid '+NEUTRAL.border,borderRadius:4},touch.card);
  var N=Object.assign({},NEUTRAL,{primary:T.primary,secondary:T.primary,glow:T.glow,id:T.id,name:T.name,fonts:{},copy:{},chartTextColor:T.chartTextColor});
  var pickTheme=useCallback(function(id){try{localStorage.setItem('dashboard_theme_explicit',id)}catch{/* Private mode denies the write; the theme still applies, it just will not persist. */}sThemeId(id);sShowPicker(false)},[]);
  var cls=function(){sSR(null);sSP(null);sSVe(null);sSCo(null);sSDe(null);sSTg(null);sSelHM(null);sSDir(null);sSGenre(null);sSCountry(null);sSCast(null)};
  useEffect(function(){if(CONFIG_ERROR){sLoading(false);return}Promise.all([sb.from('pipe_data').select('data,updated_at').eq('id',1).single(),sb.from('tag_registry').select('data').eq('id',1).single(),sb.from('subscriptions').select('data').eq('id',1).single(),fetchAllMeta(),sb.from('review_data').select('data').eq('id',1).single(),sb.from('ratings_data').select('data').eq('id',1).single(),sb.from('top50_data').select('*'),sb.from('yearbest_data').select('*')]).then(function(r){if(r[0].data&&r[0].data.data)sPd(r[0].data.data);if(r[0].data&&r[0].data.updated_at)sPipeAt(r[0].data.updated_at);if(r[1].data&&r[1].data.data)sReg(r[1].data.data);if(r[2].data&&r[2].data.data&&Array.isArray(r[2].data.data))sSubscriptions(r[2].data.data);if(r[3].data){var fm={};r[3].data.forEach(function(m){fm[m.title+'|||'+m.year]=m});sFilmMeta(fm)}if(r[4].data&&r[4].data.data){var revd=r[4].data.data;if(Array.isArray(revd)){var yr={};revd.forEach(function(x){yr[x.name+'|||'+x.year]=x.yRating});sYRatings(yr)}}if(r[5].data&&r[5].data.data){try{var rd=typeof r[5].data.data==='string'?JSON.parse(r[5].data.data):r[5].data.data;if(Array.isArray(rd))sAllRatings(rd)}catch{/* A corrupt ratings blob leaves ratings empty rather than killing the load. */}}if(r[6].data){sTop50s(r[6].data.map(function(x){return{year:x.list_year,films:x.data}}).sort(function(a,b){return a.year-b.year}))}if(r[7]&&r[7].data){var yb={};r[7].data.forEach(function(x){if(Array.isArray(x.data))yb[x.list_year]=x.data});sYearBest(yb)}sLoading(false)}).catch(function(){sLoading(false)})},[]);

  // isAdmin now means "holds a real Supabase session". It used to be a client-side
  // hash compared against a publicly-readable admin_password table, which any
  // visitor could flip in devtools -- and which never stopped anyone writing to
  // the tables directly with the anon key from the bundle. RLS (supabase/schema.sql)
  // is what actually rejects unauthenticated writes now; this only drives the UI.
  useEffect(function(){if(CONFIG_ERROR)return;var sub=null;sb.auth.getSession().then(function(r){sIsAdmin(!!(r&&r.data&&r.data.session))});var l=sb.auth.onAuthStateChange(function(_evt,session){sIsAdmin(!!session)});if(l&&l.data&&l.data.subscription)sub=l.data.subscription;return function(){if(sub)sub.unsubscribe()}},[]);
  // Deliberately silent: this used to set a saving flag that no part of the UI ever read, so a
  // save has never shown progress and a FAILED save has never said so. The flag is gone rather
  // than left looking like a feature. Wiring an indicator to these two callbacks is the fix if
  // that silence ever becomes a problem.
  // Every edit here writes immediately -- there is no draft state to lose -- but until now it did
  // so in total silence, and that is the actual reason a save button felt reassuring: nothing ever
  // confirmed anything.
  //
  // Worse, a REFUSED write looked exactly like a successful one. Supabase resolves with {error}
  // rather than rejecting, so `.then(function(){})` swallowed RLS refusals, a dropped connection
  // and a bad column alike. You could edit a subscription, see no complaint, and have saved
  // nothing. So the error has to be read out of the resolved value, not waited for as a rejection.
  var[saveStatus,sSaveStatus]=useState(null);
  // Checking res.error is NOT enough, which is worth stating plainly because it is the whole reason
  // this is more than three lines. RLS does not raise an error on a refused UPDATE; it filters the
  // row out, and PostgREST answers 204 with error null. Measured against this project's own
  // database: an anonymous update returns status 204, error null, and changes nothing.
  //
  // So the caller must ask for the affected rows back and count them. Same measurement: refused
  // gives data [], permitted gives data [{id:1}]. Without this, a session that quietly expired
  // would show a green tick over a write that never happened -- a confirmation that lies, which is
  // worse than the silence it replaced.
  var reportSave=useCallback(function(label,q){
    sSaveStatus({state:'saving',label:label});
    return Promise.resolve(q).then(function(res){
      if(res&&res.error)throw new Error(res.error.message||'refused');
      if(!res||!res.data||!res.data.length)throw new Error('the database accepted the request but changed no row \u2014 you are probably signed out');
      sSaveStatus({state:'saved',label:label,at:new Date()});
      return true;
    }).catch(function(err){
      sSaveStatus({state:'error',label:label,msg:String((err&&err.message)||err)});
      return false;
    });
  },[]);
  var savePipe=useCallback(function(d){return reportSave('Diary',sb.from('pipe_data').update({data:d,updated_at:new Date().toISOString()}).eq('id',1).select('id'))},[reportSave]);
  var saveReg=useCallback(function(d){return reportSave('Tags',sb.from('tag_registry').update({data:d,updated_at:new Date().toISOString()}).eq('id',1).select('id'))},[reportSave]);
  var saveSubs=useCallback(function(d){return reportSave('Subscriptions',sb.from('subscriptions').update({data:d,updated_at:new Date().toISOString()}).eq('id',1).select('id'))},[reportSave]);
  var saveWl=useCallback(function(d){sb.from('watchlist_data').update({data:JSON.stringify(d),updated_at:new Date().toISOString()}).eq('id',1).then(function(){})},[]);
  var saveRevs=useCallback(function(d){sb.from('review_data').update({data:d,updated_at:new Date().toISOString()}).eq('id',1).then(function(){})},[]);
  var saveRatings=useCallback(function(d){sb.from('ratings_data').update({data:d,updated_at:new Date().toISOString()}).eq('id',1).then(function(){})},[]);
  // The yearly "Top N first-time watches of YYYY" lists, one row per year.
  var saveYearBest=useCallback(function(year,d){sb.from('yearbest_data').upsert({list_year:year,data:d,updated_at:new Date().toISOString()},{onConflict:'list_year'}).then(function(){})},[]);
  var saveTop50=useCallback(function(year,d){sb.from('top50_data').upsert({list_year:year,data:d,updated_at:new Date().toISOString()},{onConflict:'list_year'}).then(function(){})},[]);
  // After a diary import, films new to it have no poster until enrichment runs. /api/enrich starts
  // that GitHub workflow at once (the daily scheduled run is the fallback if this fails), and the
  // metadata is re-read at 30 s, 1 and 2 minutes so the new posters appear without a reload.
  var reloadMeta=useCallback(function(){fetchAllMeta().then(function(r){if(r.data){var fm={};r.data.forEach(function(m){fm[m.title+'|||'+m.year]=m});sFilmMeta(fm)}}).catch(function(){})},[]);
  var startEnrich=useCallback(function(){sb.auth.getSession().then(function(r){var t=r&&r.data&&r.data.session&&r.data.session.access_token;if(!t)return;
    return fetch('/api/enrich',{method:'POST',headers:{Authorization:'Bearer '+t}}).then(function(res){if(!res.ok)return res.json().catch(function(){return{}}).then(function(j){console.warn('Poster fetch not started: '+(j.error||res.status))});
      setTimeout(reloadMeta,30000);setTimeout(reloadMeta,60000);setTimeout(reloadMeta,120000)})}).catch(function(e){console.warn('Poster fetch not started',e)})},[reloadMeta]);
  var doImport=useCallback(function(){if(!csv.trim())return;var r=csvToPipe(csv);sIR(r);if(r.pipe&&r.count>0){sPd(r.pipe);savePipe(r.pipe).then(function(ok){if(ok)startEnrich()});if(!r.e.length){sSI(false);sYr('All')}}},[csv,savePipe,startEnrich]);
  // There is deliberately no Clear. It wiped the diary, the whole tag registry and every
  // subscription in one click, behind a single "Clear all data?" -- and nothing in this app has an
  // undo, because every edit writes straight to Supabase. Nothing needs it either: Import replaces
  // the diary, and tags and subscriptions have their own editors. Please do not add it back.
  var handleLogin=useCallback(function(){if(pwBusy)return;var em=pwEmail.trim();if(!em||!pwInput){sPwErr('Email and password required');return}sPwBusy(true);sPwErr('');sb.auth.signInWithPassword({email:em,password:pwInput}).then(function(r){sPwBusy(false);if(r.error){sPwErr(r.error.message);return}sShowPwModal(false);sPwInput('');sPwEmail('');sPwErr('')}).catch(function(e){sPwBusy(false);sPwErr(String(e&&e.message||e))})},[pwEmail,pwInput,pwBusy]);
  var doSignOut=useCallback(function(){sb.auth.signOut().then(function(){sIsAdmin(false)})},[]);
  var doSetTag=function(t,cat){sReg(function(p){var n=Object.assign({},p);n[t]=Object.assign({},n[t]||{},{cat:cat||null});saveReg(n);return n})};
  var doSetParent=function(t,v){sReg(function(p){var n=Object.assign({},p);n[t]=Object.assign({},n[t]||{},{parent:v||''});saveReg(n);return n})};
  var doSetDn=function(t,dn){sReg(function(p){var n=Object.assign({},p);n[t]=Object.assign({},n[t]||{},{dn:dn||''});saveReg(n);return n})};
  var doBulkTag=function(){if(!bulkCat)return;sReg(function(p){var n=Object.assign({},p);Object.keys(tagSel).forEach(function(t){if(tagSel[t])n[t]=Object.assign({},n[t]||{},{cat:bulkCat})});saveReg(n);return n});sTagSel({});sBulkCat('')};
  var doUpSubs=function(fn){sSubscriptions(function(p){var n=fn(p);saveSubs(n);return n})};

  var[perEdit,sPerEdit]=useState(null);
  // Wide enough to cover every period already stored and a few years either side, so the year list
  // never becomes the reason a period cannot be entered.
  // Deliberately independent of `all`. The first version read the diary's earliest year to widen
  // the range, and `all` is declared fifty lines further down -- so this memo ran with it
  // undefined and took the whole page down for an admin, blank screen and all. The subscriptions'
  // own dates plus a decade of headroom cover every real case without the coupling.
  var subYears=useMemo(function(){
    var now=new Date().getFullYear();
    var ys=[now];
    subscriptions.forEach(function(s){(s.periods||[]).forEach(function(pr){
      if(pr.from)ys.push(parseInt(pr.from.slice(0,4),10));
      if(pr.to)ys.push(parseInt(pr.to.slice(0,4),10));
    })});
    ys=ys.filter(function(y){return !isNaN(y)});
    var lo=Math.min(now-12,Math.min.apply(null,ys)-1);
    var hi=Math.max(now,Math.max.apply(null,ys))+1;
    var out=[];for(var y=lo;y<=hi;y++)out.push(y);
    return out;
  },[subscriptions]);
  // A stored period is YYYY-MM strings; the dialog works in separate month and year values. These
  // two convert between the shapes so nothing else has to know about both.
  var newDraft=function(sub,index){
    var pr=index===null?{from:'',to:'',price:''}:sub.periods[index];
    return {subId:sub.id,subName:sub.name,index:index,
      fromM:pr.from?pr.from.slice(5,7):'',fromY:pr.from?pr.from.slice(0,4):'',
      toM:pr.to?pr.to.slice(5,7):'',toY:pr.to?pr.to.slice(0,4):'',
      ongoing:index!==null?!pr.to:true,
      price:index===null?'':String(pr.price)};
  };
  var draftToPeriod=function(d){
    return {from:d.fromY+'-'+d.fromM,to:d.ongoing?'':(d.toY+'-'+d.toM),price:parseFloat(d.price)||0};
  };
  var savePeriod=function(d){
    var np=draftToPeriod(d);
    doUpSubs(function(p){return p.map(function(s){
      if(s.id!==d.subId)return s;
      var periods=d.index===null?s.periods.concat([np]):s.periods.map(function(x,j){return j===d.index?np:x});
      // Chronological, so the list reads as a history rather than as insertion order.
      periods=periods.slice().sort(function(a,b){return String(a.from).localeCompare(String(b.from))});
      return Object.assign({},s,{periods:periods});
    })});
    sPerEdit(null);
  };

  // "2021-10" -> "Oct 2021". The month inputs show whatever format the browser's locale prefers
  // (mm/aaaa here), which is not the format stored, so echoing each period back in words is the
  // clearest way to say what was actually understood.
  var fmtYM=function(ym){
    if(!ym||!/^\d{4}-\d{2}$/.test(ym))return null;
    return MS[parseInt(ym.slice(5),10)-1]+' '+ym.slice(0,4);
  };
  // Says in words what this period means, and says so when it means nothing: subCostForMonth
  // ignores any period missing a start month or a price, which was previously invisible -- a
  // half-filled period looked saved and contributed zero.
  var describePeriod=function(pr){
    var a=fmtYM(pr.from),b=fmtYM(pr.to);
    if(!a)return{text:'No start month set, so this period is ignored',bad:true};
    if(pr.to&&!b)return{text:'End month not understood, so this period runs as if still open',bad:true};
    // Zero is a real answer, not a missing one: a free trial costs nothing and adding nothing to
    // the total is correct. This used to read "No price set, so this period is ignored" in orange,
    // which called a deliberate three-month Prime trial a broken row.
    if(!Number(pr.price))return{text:a+' \u2192 '+(b||'ongoing')+' \u00b7 free',bad:false};
    return{text:a+' \u2192 '+(b||'ongoing')+' \u00b7 \u20ac'+Number(pr.price).toFixed(2)+' a month',bad:false};
  };
  // Until the dir_fem column exists and has been filled, no row carries it and the hand-applied
  // tag stands; after that the tag is TMDB's answer (or the admin's), whatever the diary says.
  var all=useMemo(function(){var base=parsePipe(pd);var ready=Object.keys(filmMeta).some(function(k){return filmMeta[k]&&filmMeta[k].dir_fem!==undefined&&filmMeta[k].dir_fem!==null});if(!ready)return base;
    return base.map(function(e){var t=e.tags.filter(function(x){return x!==DIR_FEM_TAG});if(dirFemOf(metaOf(filmMeta,e.name,e.year)))t=t.concat([DIR_FEM_TAG]);return Object.assign({},e,{tags:t})})},[pd,filmMeta]);
  // Films TMDB could not answer for and the admin has not yet: the admin is asked about these.
  var dirTodo=useMemo(function(){var seen={},out=[];all.forEach(function(e){var k=e.name+'|||'+e.year;if(seen[k])return;seen[k]=1;var m=metaOf(filmMeta,e.name,e.year);if(m&&m.tmdb_id&&m.dir_fem===null&&m.dir_fem_manual!==true&&m.dir_fem_manual!==false)out.push(m)});return out},[all,filmMeta]);
  var[showDirG,sShowDirG]=useState(false);var[adminMenu,sAdminMenu]=useState(false);var[dirQ,sDirQ]=useState('');
  var setDirFem=useCallback(function(m,v){sFilmMeta(function(p){var n=Object.assign({},p);n[m.title+'|||'+m.year]=Object.assign({},m,{dir_fem_manual:v});return n});
    reportSave('Director gender',sb.from('film_metadata').update({dir_fem_manual:v}).eq('title',m.title).eq('year',m.year).select('title'))},[reportSave]);
  // Every film with ANY diary row, shorts and series included. `all` drops those two on purpose
  // so they stay out of the taste panels, but "was this logged at all?" is a different question:
  // 32 rated films are logged only as a short or an episode — Over the Garden Wall, the Black
  // Mirror instalments, the Roald Dahl shorts — and checking against `all` filed every one of
  // them under "rated, never logged", which is the opposite of true.
  var loggedKeys=useMemo(function(){
    var m={};
    (pd||'').trim().split('\n').forEach(function(l){var q=l.split('|');if(q[1])m[normName(q[1])+'|||'+parseInt(q[2])]=true});
    return m;
  },[pd]);
  var allTagCounts=useMemo(function(){var c={};all.forEach(function(e){e.tags.forEach(function(t){c[t]=(c[t]||0)+1})});return c},[all]);
  var fullReg=useMemo(function(){var r={};Object.keys(allTagCounts).forEach(function(t){r[t]=reg[t]||{cat:null,dn:''}});return r},[allTagCounts,reg]);
  var unclass=useMemo(function(){return Object.keys(fullReg).filter(function(t){return!fullReg[t].cat}).length},[fullReg]);
  var paidPlatTags=useMemo(function(){return Object.keys(fullReg).filter(function(t){return fullReg[t].cat==='platform_paid'}).sort()},[fullReg]);
  var yrs=useMemo(function(){return['All'].concat(Array.from(new Set(all.map(function(e){return e.date.slice(0,4)}))).sort())},[all]);
  var ef=useMemo(function(){var d=yr==='All'?all:all.filter(function(e){return e.date.indexOf(yr)===0});if(dateFrom)d=d.filter(function(e){return e.date>=dateFrom});if(dateTo)d=d.filter(function(e){return e.date<=dateTo});if(!iRW)d=d.filter(function(e){return!e.rewatch});return d},[all,yr,iRW,dateFrom,dateTo]);
  var ea=useMemo(function(){return iRW?all:all.filter(function(e){return!e.rewatch})},[all,iRW]);
  var dq=useMemo(function(){return calcDQ(all,fullReg,subscriptions)},[all,fullReg,subscriptions]);
  var isT=useCallback(function(e){return gP(e.tags,fullReg)==='Theater'||gV(e.tags,fullReg)!==null},[fullReg]);

  // ============================================================
  // WHICH RATING, AND COUNTED HOW — the rule for every figure on the site
  // ============================================================
  // Two independent choices, and mixing them silently is how this file grew four different
  // "average rating" figures that disagreed with each other on screen.
  //
  // WHERE THE NUMBER COMES FROM. Always ratings.csv, the score the film holds today, falling
  // back to the diary row where the export has no entry. One exception, and it is the subject
  // rather than an oversight: panels that measure the diary AGAINST ratings.csv (Second
  // thoughts) or against someone else's verdict from the same night (the Yesmine tab) must read
  // diary ratings, because that gap is the thing being shown. Today's number on both sides
  // would erase it.
  //
  // WHAT ONE ROW MEANS. Films for anything about taste -- a rewatch is not a second opinion.
  // Watches for anything about money or time -- a second ticket costs a second time, and the
  // hours were really spent. So:
  //
  //   efOnce    one row per film, current rating, honours the year filter
  //             -> distribution, taste map (all 8 sets), decade ribbon, tag lift, film lists
  //   allOnce   the same, over the whole diary, ignoring the filter
  //             -> the all-time panels under Second thoughts
  //   ef / all  one row per watch
  //             -> hero counts, hours, streaks, the Costs tab, and the rolling average
  //
  // A consequence worth knowing before comparing two panels: the site's headline average is
  // 3.20 (per film, current). The rolling-average panel reads 3.34 because it is per WATCH at
  // diary ratings -- rewatches counted separately, at the number typed on the night. Both are
  // right for their question; that panel now says so on its face.
  // ============================================================
  // FILM-LEVEL VIEW — one row per film, at the rating it holds today
  // ============================================================
  // Your CURRENT score for each film, from ratings.csv. The diary records what you typed on
  // the night; this records what the film is worth to you now.
  // Runtime by normalised title, so a rated film with no diary row can still be recognised as a
  // short. Films carry a short/series TAG only if they were logged; ratings.csv has no tags at
  // all, so runtime is the only handle on the ones that were never logged.
  var runtimeOf=useMemo(function(){
    var m={};
    Object.keys(filmMeta).forEach(function(k){var v=filmMeta[k];if(v&&v.runtime){var q=k.split('|||');m[normName(q[0])+'|||'+q[1]]=v.runtime}});
    return m;
  },[filmMeta]);
  // Letterboxd's own threshold, so the dashboard agrees with the source it imports from.
  const SHORT_MINUTES=40;
  var currentRatings=useMemo(function(){var m={};allRatings.forEach(function(r){var v=parseFloat(r.rating);if(isNaN(v))return;m[normName(r.name)+'|||'+r.year]={rating:v,date:r.date,name:r.name,year:r.year}});return m},[allRatings]);

  // Collapse any watch list to one row per film, carrying today's rating. A function rather
  // than a single memo because the year-over-year figure has to do the same thing to LAST
  // year's watches, and comparing a film average against a watch average would be a fiction.
  //
  // Two corrections in one pass. Which watch represents the film: the most recent, because a
  // first impression is not what you think of it now. And which number it carries: the one in
  // ratings.csv. Falls back to the diary rating where the export has no row, so nothing loses
  // a rating it already had.
  var onceWithCurrent=useCallback(function(list){
    var key=function(e){return normName(e.name)+'|||'+e.year},pick={};
    // Diary order, so a later entry wins -- except that a rated watch is never given up for a
    // later unrated one. That still matters for films ratings.csv does not cover, and it keeps
    // the date shown in the film lists on the watch the opinion belongs to.
    list.forEach(function(e){var k=key(e),cur=pick[k];if(!cur||e.rating!==null||cur.rating===null)pick[k]=e});
    return list.filter(function(e){return pick[key(e)]===e}).map(function(e){
      var c=currentRatings[key(e)];
      // A copy, never a mutation. These objects are shared with `all`, which the Second
      // thoughts memos read to compare the diary's number against this one; writing through
      // would quietly erase the very thing that section measures.
      return c?Object.assign({},e,{rating:c.rating}):e;
    });
  },[currentRatings]);

  // Must stay above its first consumer: as a `var` it is hoisted undefined, so a memo above
  // this line calling agg(efOnce, ...) threw on mount and blanked the page.
  var efOnce=useMemo(function(){return onceWithCurrent(ef)},[ef,onceWithCurrent]);

  // Films you rated but never logged, minus the shorts. They carry a rating, a year and full TMDB
  // metadata, which is everything a taste question needs — so they belong in the panels that ask
  // what you like. No date, no tags, no venue: nothing that needs a diary row can use them.
  var unloggedRated=useMemo(function(){
    return Object.keys(currentRatings).filter(function(k){
      if(loggedKeys[k])return false;
      var rt=runtimeOf[k];
      return !(rt&&rt<SHORT_MINUTES);
    }).map(function(k){var c=currentRatings[k];
      // date stays empty on purpose: ratings.csv records when it was RATED, and showing that in a
      // film list beside real watch dates would read as a date watched.
      return{name:c.name,year:c.year,rating:c.rating,date:'',tags:[],unlogged:true}});
  },[currentRatings,loggedKeys,runtimeOf]);

  // The population the taste panels count, switchable. Unlogged films can only join when the whole
  // diary is in view: a year or a date range asks when something was watched and they have no
  // answer, so the toggle has no effect there and says so rather than appearing to do nothing.
  var wholeDiary=yr==='All'&&!dateFrom&&!dateTo;
  var useRated=pop==='rated'&&wholeDiary;
  var efAll=useMemo(function(){
    return useRated?efOnce.concat(unloggedRated):efOnce;
  },[efOnce,unloggedRated,useRated]);
  // Average rating over WATCH rows, each at its film's current score. The Costs tab's unit has
  // to stay the watch -- a second ticket is a second payment -- but the rating it reports should
  // come from the same place as every other rating on the site.
  // Watch rows re-stamped with each film's current rating, so a drill-down list shows the same
  // numbers the panel above it averaged.
  var withCur=useCallback(function(rows){
    return (rows||[]).map(function(e){var c=currentRatings[normName(e.name)+'|||'+e.year];
      return c?Object.assign({},e,{rating:c.rating}):e});
  },[currentRatings]);
  var avgCur=useCallback(function(rows){
    var sum=0,n=0;
    rows.forEach(function(e){var c=currentRatings[normName(e.name)+'|||'+e.year];var v=c?c.rating:e.rating;
      if(v!==null&&v!==undefined){sum+=v;n++}});
    return n?sum/n:0;
  },[currentRatings]);

  // The rating figures every panel on the Taste tab quotes. Films, not watches: 47 five-star
  // diary rows are 33 films that ever got a 5 and 26 that still hold one, because Rango alone
  // was logged at five stars five times and nine former favourites have since been marked down.
  var statsOnce=useMemo(function(){
    var r=efAll.filter(function(e){return e.rating!==null});
    return{films:efAll.length,rated:r.length,
      avg:r.length?r.reduce(function(s,e){return s+e.rating},0)/r.length:0,
      five:efAll.filter(function(e){return e.rating===5}).length};
  },[efAll]);
  // The tag panel compares tagged films against a baseline, and only logged films carry tags, so
  // its baseline has to be the logged average — not the all-rated one, which the unlogged films
  // pull down by 0.14 and would inflate every tag's lift.
  var loggedAvg=useMemo(function(){var r=efOnce.filter(function(e){return e.rating!==null});
    return r.length?r.reduce(function(s,e){return s+e.rating},0)/r.length:0},[efOnce]);
  var stats=useMemo(function(){var f=ef;return{total:f.length,th:f.filter(isT).length,rw:f.filter(function(e){return e.rewatch}).length,fo:f.filter(function(e){return isForeign(e,fullReg)}).length,fr:f.filter(function(e){return gC(e.tags,fullReg).length>0}).length}},[ef,fullReg,isT]);
  // The all-time shares behind the hero meters' ticks. Same rewatch rule as the card (ea), so
  // the tick and the fill always divide by the same kind of base. Only drawn when a year or a
  // range narrows the card; on the whole diary the fill already is the all-time figure.
  var statsAll=useMemo(function(){var f=ea,n=f.length||1;return{th:f.filter(isT).length/n*100,rw:f.filter(function(e){return e.rewatch}).length/n*100,fo:f.filter(function(e){return isForeign(e,fullReg)}).length/n*100,alone:f.filter(function(e){return gC(e.tags,fullReg).length===0}).length/n*100}},[ea,fullReg,isT]);
  // Films per month for the hero's strip. A single year runs January to December (stopping at
  // the current month for the year in progress); anything else runs from the first logged month
  // to the last, empty months included, so a gap shows as a gap.
  var heroMonths=useMemo(function(){
    var c={};ef.forEach(function(e){var k=e.date.slice(0,7);c[k]=(c[k]||0)+1});
    var keys=Object.keys(c).sort();if(!keys.length)return{bars:[],max:1};
    var from,to;
    if(yr!=='All'&&!dateFrom&&!dateTo){from=yr+'-01';var now=getNowYM();to=now.slice(0,4)===yr?now:yr+'-12'}
    else{from=keys[0];to=keys[keys.length-1]}
    var bars=[],y=parseInt(from.slice(0,4)),m=parseInt(from.slice(5,7));
    while(true){var k=y+'-'+String(m).padStart(2,'0');if(k>to)break;bars.push({k:k,n:c[k]||0,l:MS[m-1]+' '+y});m++;if(m>12){m=1;y++}}
    return{bars:bars,max:Math.max.apply(null,bars.map(function(b){return b.n}).concat([1]))};
  },[ef,yr,dateFrom,dateTo]);
  // One delta, because one is displayed: the hero's "-37 since last year". This used to compute
  // six -- average rating, theater share, friend share, rewatch share, foreign share -- and show
  // none to five of them, depending on which summary tiles existed that week. Whatever is not on
  // screen is not computed, so the two cannot drift apart again.
  //
  // Null for "All" (nothing to compare against) and when the previous year has no rows at all.
  var yoy=useMemo(function(){if(yr==='All')return null;var py=String(parseInt(yr)-1),pv=all.filter(function(e){return e.date.indexOf(py)===0});if(!pv.length)return null;if(!iRW)pv=pv.filter(function(e){return!e.rewatch});var pN=pv.length,cN=ef.length;if(!pN||!cN)return null;return{films:cN-pN}},[yr,ef,all,iRW]);
  var binge=useMemo(function(){var dt=Array.from(new Set(ef.map(function(e){return e.date}))).sort();if(dt.length<2)return{streak:1,range:dt[0]||'N/A'};var ms=1,cs=1,mi=0,ci=0;for(var i=1;i<dt.length;i++){var d=Math.round((new Date(dt[i])-new Date(dt[i-1]))/864e5);if(d===1){cs++;if(cs>ms){ms=cs;mi=ci}}else{cs=1;ci=i}}var sd=dt.slice(mi,mi+ms),s0=sd[0].split('-').map(Number),sL=sd[sd.length-1].split('-').map(Number);var r;if(ms===1)r=MF[s0[1]-1]+' '+s0[2]+', '+s0[0];else if(s0[0]===sL[0]&&s0[1]===sL[1])r=MF[s0[1]-1]+' '+s0[2]+'\u2013'+sL[2]+', '+s0[0];else r=MS[s0[1]-1]+' '+s0[2]+' \u2013 '+MS[sL[1]-1]+' '+sL[2]+', '+s0[0];return{streak:ms,range:r}},[ef]);
  var hmFilms=useMemo(function(){if(!selHM)return[];return ea.filter(function(e){return e.date.slice(0,4)===selHM.yr&&parseInt(e.date.slice(5,7))===selHM.mo+1})},[ea,selHM]);
  var cumData=useMemo(function(){var yy=Array.from(new Set(ea.map(function(e){return parseInt(e.date.slice(0,4))}))).sort(function(a,b){return a-b}),last={},first={};ea.forEach(function(e){var y=parseInt(e.date.slice(0,4)),m=parseInt(e.date.slice(5,7));last[y]=Math.max(last[y]||0,m);first[y]=Math.min(first[y]||13,m)});var rows=[];for(var m=1;m<=12;m++){var row={month:MS[m-1]};yy.forEach(function(y){row[y]=m<(first[y]||1)||m>(last[y]||12)?null:ea.filter(function(e){return parseInt(e.date.slice(0,4))===y&&parseInt(e.date.slice(5,7))<=m}).length});rows.push(row)}return{data:rows,years:yy}},[ea]);
  // One bar per FILM at its current rating, not one per rating you ever typed. Counting rows
  // put a rewatched favourite in the 5-star bar five times, which is both a wrong count and a
  // distribution biased towards the films you rewatch -- exactly the ones you already like.
  // logged and only (rated, never logged) are stacked when the chip is on; count is their sum.
  var rDist=useMemo(function(){var out=[];for(var r=0.5;r<=5;r+=0.5)out.push({rating:String(r),count:0,logged:0,only:0});
    efAll.forEach(function(e){if(e.rating===null)return;var b=out[Math.round(e.rating*2)-1];if(!b)return;b.count++;if(e.unlogged)b.only++;else b.logged++});
    return out},[efAll]);
  var selFilms=useMemo(function(){return sR===null?[]:efAll.filter(function(e){return e.rating===sR})},[efAll,sR]);
  // "How much of the 1990s have you seen" is a films question, so the ribbon and the decade
  // tile count films, not watches.
  var decD=useMemo(function(){return agg(efAll,function(e){return Math.floor(e.year/10)*10+'s'}).sort(function(a,b){return a.name<b.name?-1:1})},[efAll]);
  var decF=useMemo(function(){return sDe?efAll.filter(function(e){return Math.floor(e.year/10)*10===parseInt(sDe)}):[]},[efAll,sDe]);
  var tasteTags=useMemo(function(){return Object.keys(fullReg).filter(function(t){return fullReg[t].cat==='taste'})},[fullReg]);
  // Films, at today's rating, like every other count on this tab.
  var tagD=useMemo(function(){return tasteTags.map(function(t){var m=efOnce.filter(function(e){return e.tags.indexOf(t)!==-1}),r=m.filter(function(e){return e.rating!==null});return{name:getDn(t,fullReg),tag:t,Films:m.length,Avg:r.length?parseFloat((r.reduce(function(s,e){return s+e.rating},0)/r.length).toFixed(2)):0}}).sort(function(a,b){return b.Films-a.Films})},[efOnce,tasteTags,fullReg]);
  var tagF=useMemo(function(){if(!sTg)return[];var entry=tagD.find(function(d){return d.name===sTg});return entry?efOnce.filter(function(e){return e.tags.indexOf(entry.tag)!==-1}):[]},[efOnce,sTg,tagD]);
  // A tag is a property a film either has or lacks, not a slice of the collection, so the
  // interesting number is not how many carry it but how far they sit from everything else.
  // Lift against your own average does that in one figure; a ranked count cannot.
  var tagLift=useMemo(function(){
    var base=loggedAvg;
    var rows=tagD.filter(function(d){return d.Films>0&&d.Avg>0}).map(function(d){return Object.assign({},d,{lift:d.Avg-base})});
    rows.sort(function(a,b){return b.lift-a.lift});
    // Scale to the widest bar, with a floor so a set of tiny lifts does not get magnified into
    // looking decisive. THIN marks the tags resting on too few films to trust.
    var max=Math.max.apply(null,rows.map(function(r){return Math.abs(r.lift)}).concat([0.2]));
    var tagged=efOnce.filter(function(e){return tasteTags.some(function(t){return e.tags.indexOf(t)!==-1})}).length;
    return{rows:rows,max:max,base:base,untagged:efOnce.length-tagged};
  },[tagD,statsOnce,efOnce,tasteTags]);
  var gMeta=function(e){var k=e.name+"|||"+e.year;if(filmMeta[k])return filmMeta[k];var nk=e.name.replace(/[\u2018\u2019\u0060\u00B4]/g,"'")+"|||"+e.year;if(filmMeta[nk])return filmMeta[nk];for(var key in filmMeta){if(key.split("|||")[1]===String(e.year)&&key.split("|||")[0].replace(/[\u2018\u2019\u0060\u00B4]/g,"'")===nk.split("|||")[0])return filmMeta[key]}return null};
  // What sits behind each hero figure, ranked, for the meters' hover cards. Counts are watches,
  // like the figures themselves. A film seen with two friends counts once for each of them, so
  // the friends list can add up to more than the "With friends" figure.
  //
  // Foreign is a main language other than English, read from the language tags (see isForeign), and
  // its card ranks those languages.
  var heroBreak=useMemo(function(){
    var rank=function(f,keysOf){var c={};f.forEach(function(e){keysOf(e).forEach(function(k){if(k)c[k]=(c[k]||0)+1})});
      return Object.keys(c).map(function(k){return{name:k,n:c[k]}}).sort(function(a,b){return b.n-a.n||a.name.localeCompare(b.name)})};
    var fo=ef.filter(function(e){return isForeign(e,fullReg)});
    // Dialects under their language: for each parent, how many of its films carry which dialect tag.
    // The card shows the language as usual and lists these underneath, so "French 74" can say it
    // includes three in Québécois without Québécois splitting French in two.
    var withDialects=function(rows){var d={};fo.forEach(function(e){var seen={};e.tags.forEach(function(t){var x=fullReg[t];
        if(!x||x.cat!=='language'||!x.parent||!x.parent.trim()||isEnglishTag(t,fullReg))return;var par=x.parent.trim(),nm=getDn(t,fullReg);
        if(nm===par||seen[par+'|'+nm])return;seen[par+'|'+nm]=1;(d[par]=d[par]||{})[nm]=(d[par][nm]||0)+1})});
      return rows.map(function(r){var m=d[r.name];if(!m)return r;
        return Object.assign({},r,{sub:Object.keys(m).map(function(k){return{name:k,n:m[k]}}).sort(function(a,b){return b.n-a.n||a.name.localeCompare(b.name)})})})};
    return{
      friends:rank(ef,function(e){return gC(e.tags,fullReg)}),
      venues:rank(ef.filter(isT),function(e){var v=gV(e.tags,fullReg);return[v?getDn(v,fullReg):'Theater, venue untagged']}),
      foreign:withDialects(rank(fo,function(e){return gLangs(e.tags,fullReg)})),
      // Of the films watched in the period, the ones seen most often overall: the old favourites
      // that come back every year. Rango, seen once a year, is the case it is for -- counted inside a
      // single year it would be 1 like everything else. The number is the all-time count of diary
      // entries, which is why the card's title says "all time"; a film seen only once is left out.
      // Each row also carries k, its count inside the period, which the card draws as the solid
      // part of the bar -- so Rango reads as 5 in all, 1 of them this year. Ties on the all-time
      // count put the films seen more inside the period first (Palm Springs 2/4 before 1/4).
      rewatched:(function(){var seen={},pick={},inP={};all.forEach(function(e){var k=e.name+'|||'+e.year;seen[k]=(seen[k]||0)+1});
        ef.forEach(function(e){var k=e.name+'|||'+e.year;if(seen[k]>1){pick[k]=e.name;inP[k]=(inP[k]||0)+1}});
        return Object.keys(pick).map(function(k){return{name:pick[k],n:seen[k],k:inP[k]}}).sort(function(a,b){return b.n-a.n||b.k-a.k||a.name.localeCompare(b.name)})})()
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[ef,all,fullReg,isT,filmMeta]);
  // "Favourite" needs a floor: 426 of 585 directors appear exactly once, so a
  // rating-sorted list without a threshold is topped by single-film flukes.
  // Runtime is the exception: hours are hours. You really did sit through Rango five times,
  // so this counts every watch (ef) while everything else counts every film (efOnce).
  var dirStats=useMemo(function(){var totalR=0,totalH=0,rtCount=0;ef.forEach(function(e){var m=gMeta(e);if(m&&m.runtime){totalR+=m.runtime;rtCount++}});totalH=Math.round(totalR/60);var uDir=new Set();efOnce.forEach(function(e){var m=gMeta(e);if(m&&m.directors)m.directors.split(", ").forEach(function(d){if(d)uDir.add(d)})});return{totalH:totalH,totalR:totalR,uDir:uDir.size,avgRun:rtCount?Math.round(totalR/rtCount):0,rtCount:rtCount,rtTotal:ef.length,rtMissingPct:ef.length?Math.round((ef.length-rtCount)/ef.length*100):0}},[ef,efOnce,filmMeta]);
  var yRatingsNorm=useMemo(function(){var n={};Object.keys(yRatings).sort().forEach(function(k){var p=k.split('|||');var nk=normName(p[0])+'|||'+p[1];if(!(nk in n))n[nk]=yRatings[k]});return n},[yRatings]);
  var gYR=function(name,year){var nk=normName(name)+'|||'+year;return nk in yRatingsNorm?yRatingsNorm[nk]:undefined};
  // One row per FILM, not per shared watch: Yesmine's rating is a single verdict per film, so
  // pairing it with two viewings would count the same opinion twice. Keeps the first shared
  // watch, which is the one her review was written about.
  //
  // And her side keeps its DIARY rating rather than today's value from ratings.csv -- the
  // opposite of the shelf panel, for the same reason. There, one side had only a current
  // rating, so both had to be current. Here both numbers are verdicts from the night, and
  // swapping one for a 2026 revision would manufacture disagreement that never happened.
  //
  // 'yesmine' here is the literal tag text in the Letterboxd export, so it cannot follow a
  // rename: change this string and it matches nothing and the tab empties. Same for the
  // 'Y's rating' pattern in parseReviews(). The nav button reads "Wifey" while the panels
  // underneath say Yesmine -- that is the intent, not a half-finished rename.
  var yFilms=useMemo(function(){
    var seen={},out=[];
    ef.filter(function(e){return gC(e.tags,fullReg).some(function(n){return n.toLowerCase().indexOf('yesmine')!==-1})})
      .forEach(function(e){
        var k=normName(e.name)+'|||'+e.year;if(seen[k])return;seen[k]=true;
        var yr=gYR(e.name,e.year);
        out.push({name:e.name,year:e.year,date:e.date,rating:e.rating,yRating:yr!==undefined?yr:null,
          diff:e.rating!==null&&typeof yr==='number'?Math.abs(e.rating-yr):null,
          signed:e.rating!==null&&typeof yr==='number'?yr-e.rating:null});
      });
    return out;
  },[ef,yRatingsNorm,fullReg]);
  var yStats=useMemo(function(){
    if(!yFilms.length)return{count:0,rated:0,myAvg:0,yAvg:0,agree:0,disagree:[]};
    var myS=0,myC=0,yS=0,yC=0;
    yFilms.forEach(function(f){if(f.rating!==null){myS+=f.rating;myC++}if(typeof f.yRating==='number'){yS+=f.yRating;yC++}});
    var sorted=yFilms.filter(function(f){return f.diff!==null}).sort(function(a,b){return b.diff-a.diff});
    return{count:yFilms.length,rated:yC,myAvg:myC?myS/myC:0,yAvg:yC?yS/yC:0,
      agree:yFilms.filter(function(f){return f.diff!==null&&f.diff<=0.5}).length,disagree:sorted.slice(0,10)};
  },[yFilms]);
  // Everything that needs both numbers present. r is Pearson: 1 would mean the two of them
  // rank films identically, 0 that one says nothing about the other. Bias is the mean signed
  // gap, which r deliberately ignores -- two people can agree perfectly on order while one
  // marks a half-star lower throughout.
  var yAnalysis=useMemo(function(){
    var pairs=yFilms.filter(function(f){return f.signed!==null});
    // The films that fall out -- a "sleep"/"memory" verdict instead of a number, or no rating
    // from her yet -- used to be counted out in a line under the tiles. "N with both ratings"
    // under Films together already says how many are missing, so it was saying it twice.
    if(pairs.length<3)return{pairs:[],n:0,r:null,bias:0,within:0,yHigher:0,bHigher:0,same:0,dist:[],cells:[],genres:[]};
    var b=pairs.map(function(f){return f.rating}),y=pairs.map(function(f){return f.yRating});
    var mean=function(a){return a.reduce(function(s,v){return s+v},0)/a.length};
    var mb=mean(b),my=mean(y);
    var cov=0,vb=0,vy=0;
    pairs.forEach(function(_,i){cov+=(b[i]-mb)*(y[i]-my);vb+=Math.pow(b[i]-mb,2);vy+=Math.pow(y[i]-my,2)});
    var r=(vb&&vy)?cov/Math.sqrt(vb*vy):null;
    // Identical (x,y) pairs stack on one pixel, so collapse and size the dot by how many.
    var cells={};pairs.forEach(function(f){var k=f.rating+'|'+f.yRating;if(!cells[k])cells[k]={x:f.rating,y:f.yRating,n:0,films:[],names:[]}/* films: rows for the drill; names: strings for the tooltip */;cells[k].n++;cells[k].names.push(f.name);cells[k].films.push(f)});
    var buckets={};pairs.forEach(function(f){if(!buckets[f.signed])buckets[f.signed]=[];buckets[f.signed].push(f)});
    var dist=Object.keys(buckets).map(Number).sort(function(a,c){return a-c}).map(function(d){return{d:d,label:(d>0?'+':'')+d.toFixed(1),count:buckets[d].length,films:buckets[d]}});
    // Where the two of them part company. A floor of 5 shared films, because one thriller
    // neither liked is not a pattern.
    var g={};pairs.forEach(function(f){var m=gMeta(f);if(!m||!m.genres)return;m.genres.split(', ').forEach(function(x){if(x){if(!g[x])g[x]=[];g[x].push(f)}})});
    var genres=Object.keys(g).filter(function(k){return g[k].length>=5}).map(function(k){return{name:k,n:g[k].length,gap:mean(g[k].map(function(f){return f.signed})),films:g[k]}}).sort(function(a,c){return c.gap-a.gap});
    return{pairs:pairs,n:pairs.length,r:r,bias:mean(pairs.map(function(f){return f.signed})),
      // Averaged over the paired films only, both of them. Taking his across all 127 shared
      // films while hers came from the 114 she scored numerically put two averages side by
      // side that were measuring different sets -- and made the difference between them
      // disagree with the bias tile two columns over. Now 3.41 minus 3.21 is the -0.20.
      bAvg:mb,yAvg:my,
      within:pairs.filter(function(f){return Math.abs(f.signed)<=0.5}).length,
      yHigher:pairs.filter(function(f){return f.signed>0}).length,
      bHigher:pairs.filter(function(f){return f.signed<0}).length,
      same:pairs.filter(function(f){return f.signed===0}).length,
      dist:dist,cells:Object.keys(cells).map(function(k){return cells[k]}),genres:genres};
  },[yFilms,filmMeta]);

  // ============================================================
  // SECOND THOUGHTS — the diary's ratings against ratings.csv
  // ============================================================
  // ratings.csv holds your CURRENT score for a film; the diary holds what you gave it on
  // the night. Three different things live in the gap, and none of them respects the year
  // filter — a change of mind belongs to the whole history, not to one year:
  //   drift     two or more rated watches of the same film — a rewatch moved the number
  //   re-scored the current rating differs from the last one you logged
  //   preDiary  rated but never logged at all: the films you saw before the diary existed
  // allRatings was loaded into state and read by nothing until now.
  var diaryByFilm=useMemo(function(){var m={};all.forEach(function(e){if(e.rating===null)return;var k=normName(e.name)+'|||'+e.year;if(!m[k])m[k]={name:e.name,year:e.year,watches:[]};m[k].watches.push({date:e.date,rating:e.rating})});Object.keys(m).forEach(function(k){m[k].watches.sort(function(a,b){return a.date<b.date?-1:1})});return m},[all]);
  var revisions=useMemo(function(){
    var rows=[],drift=[];
    Object.keys(diaryByFilm).forEach(function(k){
      var f=diaryByFilm[k],w=f.watches,first=w[0].rating,lastLogged=w[w.length-1].rating;
      // No row in ratings.csv means nothing was re-scored, so the last logged rating stands.
      var cur=currentRatings[k]?currentRatings[k].rating:lastLogged;
      if(w.length>1)drift.push({name:f.name,year:f.year,first:first,last:lastLogged,delta:lastLogged-first,watches:w.length,date:w[w.length-1].date});
      if(Math.abs(cur-first)>=0.01)rows.push({name:f.name,year:f.year,from:first,to:cur,delta:cur-first,
        how:(w.length>1&&Math.abs(lastLogged-first)>=0.01)?'rewatched':'re-scored'});
    });
    rows.sort(function(a,b){return Math.abs(b.delta)-Math.abs(a.delta)});
    var up=rows.filter(function(r){return r.delta>0}).sort(function(a,b){return b.delta-a.delta});
    var down=rows.filter(function(r){return r.delta<0}).sort(function(a,b){return a.delta-b.delta});
    // Identical (first,last) pairs land on the same pixel, so collapse them and size the
    // dot by how many films sit there — otherwise the scatter reads as ten dots, not 80.
    var pairs={};drift.forEach(function(d){var pk=d.first+'|'+d.last;if(!pairs[pk])pairs[pk]={x:d.first,y:d.last,n:0,films:[],names:[]}/* films: rows for the drill; names: strings for the tooltip */;pairs[pk].n++;pairs[pk].names.push(d.name);
      pairs[pk].films.push({name:d.name,year:d.year,rating:d.last,date:d.date})});
    // Keyed off loggedKeys — every diary row there is, rated or not, feature or short. diaryByFilm
    // holds only rated films, and `all` holds only features, so both undercount what was logged.
    var preDiary=Object.keys(currentRatings).filter(function(k){
      if(loggedKeys[k])return false;                      // logged, including as a short or an episode
      var rt=runtimeOf[k];
      return !(rt&&rt<SHORT_MINUTES);                     // and never a short, where the runtime says so
    }).map(function(k){return currentRatings[k]});
    return{rows:rows,up:up,down:down,drift:drift,pairs:Object.keys(pairs).map(function(k){return pairs[k]}),preDiary:preDiary,
      net:rows.length?rows.reduce(function(s,r){return s+r.delta},0)/rows.length:0,
      riser:up[0]||null,faller:down[0]||null};
  },[diaryByFilm,currentRatings,loggedKeys,runtimeOf]);
  // Which direction the slope chart is showing. revisions.up and .down are already split and
  // sorted by size of change; 'all' keeps the by-magnitude order so the biggest movers lead
  // whichever way they went.
  var heartRows=heartDir==='up'?revisions.up:heartDir==='down'?revisions.down:revisions.rows;
  // Rolling mean over the last 50 rated watches, in diary order. A per-year average hides
  // the shape; 50 is wide enough that one generous week does not move the line.
  var inflation=useMemo(function(){
    var rated=all.filter(function(e){return e.rating!==null}).slice().sort(function(a,b){return a.date<b.date?-1:1});
    var W=50;if(rated.length<W+10)return{data:[],rated:[],mean:0,w:W};
    // One point per rating rather than per month, each carrying its index so the window behind
    // it can be listed on click, and the exact date so the tooltip is not limited to a month.
    var out=[],sum=0;
    for(var i=0;i<rated.length;i++){sum+=rated[i].rating;if(i>=W)sum-=rated[i-W].rating;
      if(i>=W-1)out.push({x:out.length,i:i,d:rated[i].date.slice(0,7),date:rated[i].date,name:rated[i].name,year:rated[i].year,rating:rated[i].rating,avg:sum/W})}
    return{data:out,rated:rated,mean:rated.reduce(function(s,e){return s+e.rating},0)/rated.length,w:W};
  },[all]);

  // ============================================================
  // TASTE MAP / RIBBON / POSTER WALL — the profile numbers, re-shaped
  // ============================================================
  var quadCfg=QUAD_SETS.filter(function(q){return q.id===quadSet})[0]||QUAD_SETS[0];
  // Built from efOnce for every set: on one chart with one axis labelled "films seen", a set
  // that counted watches would be plotting a different quantity from the set beside it.
  // Genres, directors, cast, countries and decades come from metadata, which every rated film has,
  // so they run off efAll. Friends, platforms and theatres come from diary tags, which only a
  // logged film can carry, so they stay on efOnce and say so in the caption.
  // efOnce keeps one row per film (its latest watch), but friends, platforms and theatres belong
  // to each watch: 2001 seen at Pathé Batignolles and later at the Christine counted for the
  // Christine only. So those three sets credit the film to everything from ANY of its watches in
  // the period, still once per film and with today's rating.
  var watchTags=useMemo(function(){var m={};ef.forEach(function(e){var k=e.name+'|||'+e.year;var w=m[k]||(m[k]={friend:{},plat:{},venue:{}});
    gC(e.tags,fullReg).forEach(function(c){w.friend[c]=1});w.plat[gP(e.tags,fullReg)]=1;var v=gV(e.tags,fullReg);if(v)w.venue[getDn(v,fullReg)]=1});return m},[ef,fullReg]);
  var wKeys=function(e,set){var w=watchTags[e.name+'|||'+e.year];return w?Object.keys(w[set]):[]};
  var quadData=useMemo(function(){return{
    genre:aggMulti(efAll,function(e){var m=gMeta(e);return m&&m.genres?m.genres.split(', '):[]}),
    dir:aggMulti(efAll,function(e){var m=gMeta(e);return m&&m.directors?m.directors.split(', '):[]}),
    cast:aggMulti(efAll,function(e){var m=gMeta(e);return m&&m.cast_members?m.cast_members.split(', '):[]}),
    friend:aggMulti(efOnce,function(e){return wKeys(e,'friend')}),
    // gP folds every cinema watch into one "Theater" bucket, which is the right grain here:
    // the platform question is how a film reached you, and the venue set answers which room.
    plat:aggMulti(efOnce,function(e){return wKeys(e,'plat')}),
    venue:aggMulti(efOnce,function(e){return wKeys(e,'venue')}),
    country:aggMulti(efAll,function(e){var m=gMeta(e);return m&&m.countries?m.countries.split(', '):[]}),
    decade:aggMulti(efAll,function(e){return[Math.floor(e.year/10)*10+'s']})
  }},[efAll,efOnce,filmMeta,fullReg,watchTags]);
  var quadSrc=quadData[quadSet]||quadData.genre;
  // Whatever is selected in the set currently on the map, and the films behind it. Runs off
  // efOnce so the list length matches the count the dot was plotted at.
  var quadSelName=quadSet==='dir'?sDir:quadSet==='cast'?sCast:quadSet==='friend'?sCo:quadSet==='country'?sCountry:quadSet==='decade'?sDe:quadSet==='plat'?sP:quadSet==='venue'?sVe:sGenre;
  var quadFilms=useMemo(function(){
    if(!quadSelName)return[];
    return (quadCfg.diaryOnly?efOnce:efAll).filter(function(e){
      if(quadSet==='friend'||quadSet==='plat'||quadSet==='venue')return wKeys(e,quadSet).indexOf(quadSelName)!==-1;
      if(quadSet==='decade')return Math.floor(e.year/10)*10===parseInt(quadSelName);
      var m=gMeta(e);if(!m)return false;
      var f=quadSet==='dir'?m.directors:quadSet==='cast'?m.cast_members:quadSet==='country'?m.countries:m.genres;
      return !!f&&f.split(', ').indexOf(quadSelName)!==-1;
    });
  },[efOnce,efAll,quadCfg,quadSet,quadSelName,fullReg,filmMeta,watchTags]);
  var quad=useMemo(function(){
    var pts=quadSrc.filter(function(d){return d.Films>=quadCfg.min&&d.Avg>0});
    if(!pts.length)return{pts:[],plain:[],labeled:[],mx:0,my:0,yDom:[0,5]};
    // Medians, not means: a couple of huge genres would drag a mean right and leave three
    // of the four quadrants empty.
    var med=function(a){var s=a.slice().sort(function(x,y){return x-y});return s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2};
    var mx=med(pts.map(function(d){return d.Films})),my=med(pts.map(function(d){return d.Avg}));
    var avgs=pts.map(function(d){return d.Avg});
    var lo=Math.max(0,Math.floor(Math.min.apply(null,avgs)*4)/4-0.15),hi=Math.min(5,Math.ceil(Math.max.apply(null,avgs)*4)/4+0.15);
    // Label the extremes, not the top six by count: the biggest categories cluster in the
    // same crowded band, so six count-ranked labels collided with each other and with their
    // own dots. The three most-watched plus the best- and worst-rated sit far apart by
    // construction, which is what keeps the labels legible.
    var top={};
    var byA=pts.slice().sort(function(a,b){return b.Avg-a.Avg});
    pts.slice().sort(function(a,b){return b.Films-a.Films}).slice(0,3).forEach(function(d){top[d.name]=1});
    top[byA[0].name]=1;top[byA[byA.length-1].name]=1;
    return{pts:pts,plain:pts.filter(function(d){return!top[d.name]}),labeled:pts.filter(function(d){return top[d.name]}),mx:mx,my:my,yDom:[lo,hi]};
  },[quadSrc,quadCfg]);
  // The quadrants name a position on the two axes and nothing else. This is also why the
  // wording no longer varies by set: "a dead end" was a fair verdict on a genre and a rude one
  // about someone's mother, and a literal label cannot be rude about anybody. A visitor who
  // does not know whose diary this is can still read it.
  // corners run top-left, top-right, bottom-left, bottom-right.
  var QUAD_WORDS={
    hh:'Many films, rated above the median',hl:'Many films, rated below the median',
    lh:'Few films, rated above the median',ll:'Few films, rated below the median',
    corners:['Few films \u00B7 rated higher','Many films \u00B7 rated higher','Few films \u00B7 rated lower','Many films \u00B7 rated lower']
  };
  var qw=QUAD_WORDS;
  // A search highlights rather than filters: 71 directors on one plot, and finding one by eye is
  // the actual difficulty. Filtering would also move the median crosshair, which would silently
  // redefine every quadrant — so the population and the medians stay put and the matches simply
  // come forward while the rest recede.
  var quadHit=useMemo(function(){
    var q=quadQ.trim().toLowerCase();
    if(!q)return null;
    return{
      hit:quad.pts.filter(function(d){return d.name.toLowerCase().indexOf(q)!==-1}),
      miss:quad.pts.filter(function(d){return d.name.toLowerCase().indexOf(q)===-1})
    };
  },[quadQ,quad]);
  var quadPick=function(name){cls();if(quadSet==='genre')sSGenre(name);else if(quadSet==='dir')sSDir(name);else if(quadSet==='cast')sSCast(name);else if(quadSet==='friend')sSCo(name);else if(quadSet==='plat')sSP(name);else if(quadSet==='venue')sSVe(name);else if(quadSet==='country')sSCountry(name);else if(quadSet==='decade')sSDe(name)};
  // Every decade from the earliest watched to the latest, present or not: the empty slots
  // are the point of the ribbon. Width carries the count, so the gaps are visible as gaps.
  var decRibbon=useMemo(function(){
    var by={};decD.forEach(function(d){by[parseInt(d.name)]=d});
    var present=Object.keys(by).map(Number);if(!present.length)return[];
    var lo=Math.min.apply(null,present),hi=Math.max.apply(null,present),out=[];
    for(var d=lo;d<=hi;d+=10){var e=by[d];out.push({dec:d,label:d+'s',Films:e?e.Films:0,Avg:e?e.Avg:0})}
    // Share of the collection. The width already encodes it, but a width cannot be read to a
    // number, and "a third of everything is from the 2020s" is the sentence this chart is for.
    var tot=out.reduce(function(a,x){return a+x.Films},0);
    out.forEach(function(x){x.pct=tot?x.Films/tot*100:0});
    return out;
  },[decD]);
  var decFill=function(diff){var k=Math.min(1,Math.abs(diff)/0.5);return k<0.1?N.surfaceAlt:blend(diff>0?VIZ_GOOD:VIZ_MARK,N.surfaceAlt,1-k)};
  // Figures the Ratings asides quote: the never-logged average and the rewatch split.
  var ratFind=useMemo(function(){
    var oN=0,oS=0;rDist.forEach(function(b){oN+=b.only;oS+=b.only*parseFloat(b.rating)});
    var rU=0,rD=0,rS=0;revisions.drift.forEach(function(d){if(d.delta>0)rU++;else if(d.delta<0)rD++;else rS++});
    return{onlyAvg:oN?oS/oN:null,rU:rU,rD:rD,rS:rS};
  },[rDist,revisions]);
  // The list is a snapshot per year, so a film is either on the current one or it fell off.
  // Those are two different things to look at and they now get two tables: the list as it
  // stands, and everything that was on it once. Ordering the departed by when they left, then
  // by the rank they left from, reads as a history rather than an alphabet.
  var top50Evo=useMemo(function(){
    if(!top50s.length)return{years:[],last:null,current:[],gone:[]};
    var yrs=top50s.map(function(t){return t.year}).sort();
    var last=yrs[yrs.length-1];
    var fm={};
    top50s.forEach(function(t){(t.films||[]).forEach(function(fi){var k=fi.name+'|||'+fi.year;if(!fm[k])fm[k]={name:fi.name,year:fi.year,ranks:{}};fm[k].ranks[t.year]=fi.pos})});
    var films=Object.keys(fm).map(function(k){return fm[k]});
    var current=films.filter(function(f){return f.ranks[last]!==undefined}).sort(function(a,b){return a.ranks[last]-b.ranks[last]});
    var gone=films.filter(function(f){return f.ranks[last]===undefined}).map(function(f){
      var present=yrs.filter(function(y){return f.ranks[y]!==undefined});
      var ly=present[present.length-1];
      return Object.assign({},f,{lastYear:ly,lastRank:f.ranks[ly]});
    }).sort(function(a,b){return(b.lastYear-a.lastYear)||(a.lastRank-b.lastRank)});
    // A Top 50 can rank a film that was never logged — three of them are — so this list is a
    // third set, neither the diary nor ratings.csv. Counted here so the tab can say so.
    var logged={};all.forEach(function(e){logged[normName(e.name)+'|||'+e.year]=true});
    var unlogged=films.filter(function(f){return!logged[normName(f.name)+'|||'+f.year]}).length;
    return{years:yrs,last:last,current:current,gone:gone,total:films.length,unlogged:unlogged};
  },[top50s,all]);

  // Where a poster leads. First the Letterboxd URI from the export: for a diary entry that is the
  // entry itself, with its rating and review. A film card with no entry of its own takes the latest
  // of its film's entries. Diaries imported before the URI was kept have none, so until the next
  // import the film page stands in, through Letterboxd's own redirect from a TMDB id.
  var uriByFilm=useMemo(function(){var m={};all.forEach(function(e){if(e.uri)m[normName(e.name)+'|||'+e.year]=e.uri});return m},[all]);
  var lbHref=function(f,own){if(own)return own;var u=uriByFilm[normName(f.name)+'|||'+f.year];if(u)return u;var m=gMeta(f);return m&&m.tmdb_id?'https://letterboxd.com/tmdb/'+m.tmdb_id+'/':null};

  // ===== OVERVIEW: what was watched, and the year's pace =====
  // Best of the period. Over the whole diary the answer is your own Top 50, which already settles
  // what 35 five-star films cannot: their order. Over a year or a range it is every film rated 5
  // there -- 8 to 11 a year, few enough to show them all -- topped up with 4.5 when a period has
  // fewer than six. Ties sort by Top 50 rank, then by when they were watched.
  // A single year with its own "Top N first-time watches" list uses that list instead: it is
  // the ranking you made for that year, so it beats any rule built from star ratings.
  var bestOf=useMemo(function(){
    var yl=yr!=='All'&&!dateFrom&&!dateTo&&yearBest[parseInt(yr)];
    if(yl&&yl.length){
      var cur={};efOnce.forEach(function(e){cur[normName(e.name)+'|||'+e.year]=e.rating});
      return{kind:'list',count:yl.length,films:yl.slice().sort(function(a,b){return a.pos-b.pos}).slice(0,10).map(function(f){var k=normName(f.name)+'|||'+f.year;
        return{name:f.name,year:f.year,meta:gMeta(f),rating:cur[k]!=null?cur[k]:null,badge:f.pos,href:lbHref(f)}})};
    }
    var rank={};top50Evo.current.forEach(function(f){rank[normName(f.name)+'|||'+f.year]=f.ranks[top50Evo.last]});
    var ratingOf={};efOnce.forEach(function(e){ratingOf[normName(e.name)+'|||'+e.year]=e.rating});
    if(wholeDiary&&top50Evo.current.length){
      return{kind:'top',films:top50Evo.current.slice(0,10).map(function(f){var k=normName(f.name)+'|||'+f.year;
        return{name:f.name,year:f.year,meta:gMeta(f),rating:ratingOf[k]!=null?ratingOf[k]:null,badge:f.ranks[top50Evo.last],href:lbHref(f)}})};
    }
    var five=efOnce.filter(function(e){return e.rating===5});
    var pool=five.length>=6?five:five.concat(efOnce.filter(function(e){return e.rating===4.5}));
    var sorted=pool.slice().sort(function(a,b){
      if(a.rating!==b.rating)return b.rating-a.rating;
      var ra=rank[normName(a.name)+'|||'+a.year],rb=rank[normName(b.name)+'|||'+b.year];
      if(ra!=null||rb!=null)return(ra==null?999:ra)-(rb==null?999:rb);
      return a.date<b.date?-1:1});
    return{kind:'rated',fives:five.length,films:sorted.slice(0,12).map(function(e){var k=normName(e.name)+'|||'+e.year;
      return{name:e.name,year:e.year,meta:gMeta(e),rating:e.rating,badge:rank[k]!=null?rank[k]:null,note:rank[k]!=null?'#'+rank[k]+' in your Top 50':'',href:lbHref(e)}})};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[efOnce,top50Evo,wholeDiary,filmMeta,uriByFilm,yearBest,yr,dateFrom,dateTo]);

  // The last ten diary entries, rewatches included -- ten, so the row lines up with the Top 10 under it: what was on lately, whatever the filters say.
  var recent=useMemo(function(){
    return all.slice().sort(function(a,b){return a.date<b.date?1:a.date>b.date?-1:0}).slice(0,10).map(function(e){
      var p=e.date.split('-').map(Number);
      return{name:e.name,year:e.year,meta:gMeta(e),rating:e.rating,sub:MS[p[1]-1]+' '+p[2]+(e.rewatch?' ↻':''),note:e.rewatch?'rewatch':'',href:lbHref(e,e.uri)}});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[all,filmMeta,uriByFilm]);

  // The pace chart's one sentence. The year in focus is the selected one, or the latest under All.
  // A year in progress is held against every other year at the same calendar date; a finished one
  // by its total. Only years the diary covers from January are ranked -- 2021 starts in October,
  // so calling it the slowest would be a fact about the diary, not about you.
  var pace=useMemo(function(){
    var ys=cumData.years;if(!ys.length)return null;
    var fy=yr!=='All'?parseInt(yr):ys[ys.length-1];
    var now=new Date(),cy=now.getFullYear(),live=fy===cy;
    var md=live?String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0'):'12-31';
    var count={},firstM={};
    ea.forEach(function(e){var y=parseInt(e.date.slice(0,4)),m=parseInt(e.date.slice(5,7));firstM[y]=Math.min(firstM[y]||13,m);if(e.date.slice(5)<=md)count[y]=(count[y]||0)+1});
    var n=count[fy]||0,prev=count[fy-1];
    var full=ys.filter(function(y){return firstM[y]===1&&y!==fy&&(y<cy||!live)});
    var when=live?MF[now.getMonth()]+' '+now.getDate():'the end of the year';
    var title,sub;
    if(firstM[fy]>1){title=fy+': the diary starts in '+MF[firstM[fy]-1];sub=n+' films logged that year'}
    else{
      // No superlative in a year's first four weeks: three films on January 5th can be 'the fastest
      // year so far' on the strength of one evening. Until then the title only compares with last year.
      var early=live&&(now-new Date(cy,0,1))/864e5<28;
      var slowest=!early&&full.length&&full.every(function(y){return n<(count[y]||0)}),fastest=!early&&full.length&&full.every(function(y){return n>(count[y]||0)});
      var diff=prev!=null&&firstM[fy-1]===1?n-prev:null;
      var vs=diff==null?'':diff===0?'level with '+(fy-1):Math.abs(diff)+(diff>0?' ahead of ':' behind ')+(fy-1);
      if(slowest)title=fy+(live?' is your slowest year so far':' was your quietest year');
      else if(fastest)title=fy+(live?' is your fastest year so far':' was your busiest year');
      else title=fy+(live?' is ':' finished ')+(vs||'on '+n+' films');
      sub=n+' films by '+when+(prev!=null&&firstM[fy-1]===1?', against '+prev+' in '+(fy-1):'');
    }
    var lastIdx=-1;cumData.data.forEach(function(r,i){if(r[String(fy)]!=null)lastIdx=i});
    return{fy:fy,title:title,sub:sub,lastIdx:lastIdx};
  },[cumData,ea,yr]);
  var tagAllSorted=useMemo(function(){return Object.keys(fullReg).sort(function(a,b){return(allTagCounts[b]||0)-(allTagCounts[a]||0)})},[fullReg,allTagCounts]);
  var tagFiltered=useMemo(function(){return tagAllSorted.filter(function(t){return!tagSearch||t.indexOf(tagSearch.toLowerCase())!==-1})},[tagAllSorted,tagSearch]);
  var tagSelCount=useMemo(function(){return Object.keys(tagSel).filter(function(k){return tagSel[k]}).length},[tagSel]);
  var tagGrouped=useMemo(function(){var g={_un:[]};CATS.forEach(function(c){g[c]=[]});tagFiltered.forEach(function(t){var c=fullReg[t]&&fullReg[t].cat;if(c&&g[c])g[c].push(t);else g._un.push(t)});return g},[tagFiltered,fullReg]);
  var costYrs=useMemo(function(){return['All'].concat(Array.from(new Set(all.map(function(e){return e.date.slice(0,4)}))).sort())},[all]);
  var costData=useMemo(function(){var now=getNowYM();return Array.from(new Set(all.map(function(e){return e.date.slice(0,4)}))).sort().map(function(y){
    var films=all.filter(function(e){return e.date.indexOf(y)===0});var st=0,sbk=[];subscriptions.forEach(function(sub){sub.periods.forEach(function(pr){if(!pr.from||!pr.price)return;var pTo=pr.to||now,yS=y+'-01',yE=y+'-12',eF=pr.from>yS?pr.from:yS,eT=pTo<yE?pTo:yE;if(eF>eT)return;var mo=mBt(eF,eT),co=mo*pr.price;st+=co;sbk.push({name:sub.name,mo:mo,price:pr.price,cost:co})})});
    var tt=0,tc=0,rt=0,rc=0;films.forEach(function(e){var vn=gV(e.tags,fullReg);if(vn&&getCat(vn,fullReg)==='sub_venue'&&!isSubCovAt(e.date,subscriptions)){var p=gTP(e.tags,fullReg);if(p!==null){tt+=p;tc++}}if(vn&&getCat(vn,fullReg)==='indie_venue'){var p2=gTP(e.tags,fullReg);if(p2!==null){tt+=p2;tc++}}if(vn&&getCat(vn,fullReg)==='sub_venue'&&isSubCovAt(e.date,subscriptions)){var p3=gTP(e.tags,fullReg);if(p3!==null){tt+=p3;tc++}}if(e.tags.some(function(t){return getCat(t,fullReg)==='platform_rental'})){var p4=gTP(e.tags,fullReg);if(p4!==null){rt+=p4;rc++}}});
    var tot=st+tt+rt;return{yr:y,films:films.length,st:st,sbk:sbk,tt:tt,tc:tc,rt:rt,rc:rc,tot:tot,pf:films.length?tot/films.length:0}})},[all,subscriptions,fullReg]);
  // Theatre visits with no price tag, for whichever year the Costs tab is showing. dq is
  // all-time, so it has to be narrowed here or the pill would contradict the cards beside it.
  var noPriceCost=useMemo(function(){return costYr==='All'?dq.nP:dq.nP.filter(function(e){return e.date.indexOf(costYr)===0})},[dq,costYr]);
  var costDataFilt=useMemo(function(){return costYr==='All'?costData:costData.filter(function(d){return d.yr===costYr})},[costData,costYr]);
  // The per-platform rows are gone with the breakdown table they fed. "Which platforms pay
  // off" answers the same question on two axes, and it is built from platRankSub/platRankPlat,
  // so nothing here ever fed it.
  var allTimeTotals=useMemo(function(){var st=0,tt=0,tc=0,rt=0,rc=0,fn=0;costData.forEach(function(d){st+=d.st;tt+=d.tt;tc+=d.tc;rt+=d.rt;rc+=d.rc;fn+=d.films});var tot=st+tt+rt;return{st:st,tt:tt,tc:tc,rt:rt,rc:rc,tot:tot,films:fn,pf:fn?tot/fn:0}},[costData]);
  var monthlySpend=useMemo(function(){if(!all.length)return[];var months=[];var first=all[0].date.slice(0,7),last=all[all.length-1].date.slice(0,7);var cur=first;while(cur<=last){months.push(cur);var p=cur.split('-').map(Number);p[1]++;if(p[1]>12){p[0]++;p[1]=1}cur=p[0]+'-'+String(p[1]).padStart(2,'0')}return months.map(function(ym){var sc=subCostForMonth(ym,subscriptions);var mF=all.filter(function(e){return e.date.slice(0,7)===ym});var tk=0,rl=0;mF.forEach(function(e){var vn=gV(e.tags,fullReg);if(vn){var pr=gTP(e.tags,fullReg);if(pr!==null)tk+=pr}if(e.tags.some(function(t){return getCat(t,fullReg)==='platform_rental'})){var p2=gTP(e.tags,fullReg);if(p2!==null)rl+=p2}});return{m:MS[parseInt(ym.slice(5))-1]+' '+ym.slice(2,4),ym:ym,subs:sc,tickets:tk,rentals:rl,total:sc+tk+rl}})},[all,subscriptions,fullReg]);
  var monthlyFilt=useMemo(function(){if(costYr==='All')return monthlySpend;return monthlySpend.filter(function(m){return m.ym.indexOf(costYr)===0})},[monthlySpend,costYr]);
  var cpfData=useMemo(function(){var src=monthlyFilt;if(src.length<2)return[];var cs=costYr==='All'?3:1;var res=[];for(var i=0;i<src.length;i+=cs){var ch=src.slice(i,i+cs);var cost=ch.reduce(function(s,m){return s+m.total},0);var fl=ch[0].m,ll=ch[ch.length-1].m;var fc=0;ch.forEach(function(m){fc+=all.filter(function(e){return e.date.slice(0,7)===m.ym}).length});res.push({q:fl,period:cs===1?fl:fl+' \u2013 '+ll,cost:cost,films:fc,cpf:fc?cost/fc:0})}return res},[monthlyFilt,all,costYr]);
  var platRankSub=useMemo(function(){var now=getNowYM();var src=costYr==='All'?all:all.filter(function(e){return e.date.indexOf(costYr)===0});var rows=[];subscriptions.forEach(function(sub){var tc=0;sub.periods.forEach(function(pr){if(!pr.from||!pr.price)return;var to=pr.to||now;if(costYr!=='All'){var yS=costYr+'-01',yE=costYr+'-12',eF=pr.from>yS?pr.from:yS,eT=to<yE?to:yE;if(eF>eT)return;tc+=mBt(eF,eT)*pr.price}else{tc+=mBt(pr.from,to)*pr.price}});var covF=src.filter(function(e){var ym=e.date.slice(0,7);var inP=sub.periods.some(function(pr){if(!pr.from)return false;return ym>=pr.from&&ym<=(pr.to||now)});if(!inP)return false;if(sub.platforms.indexOf('_theater_sub')!==-1){var vn=gV(e.tags,fullReg);return vn&&getCat(vn,fullReg)==='sub_venue'}return e.tags.some(function(t){return sub.platforms.indexOf(t)!==-1})});if(covF.length>0&&tc>0)rows.push({name:sub.name,cost:tc,films:covF.length,cpf:tc/covF.length,rows:covF,avg:avgCur(covF)})});var rc=0,rn=0,rF=[];src.forEach(function(e){if(e.tags.some(function(t){return getCat(t,fullReg)==='platform_rental'})){rn++;rF.push(e);var p=gTP(e.tags,fullReg);if(p!==null)rc+=p}});if(rn>0&&rc>0)rows.push({name:'Rental',cost:rc,films:rn,cpf:rc/rn,rows:rF,avg:avgCur(rF)});var tkF=[],tkC=0;src.forEach(function(e){var vn=gV(e.tags,fullReg);if(!vn)return;var cat=getCat(vn,fullReg);if(cat==='indie_venue'||(cat==='sub_venue'&&!isSubCovAt(e.date,subscriptions))){tkF.push(e);var p=gTP(e.tags,fullReg);if(p!==null)tkC+=p}});if(tkF.length&&tkC>0)rows.push({name:'Theaters (per ticket)',cost:tkC,films:tkF.length,cpf:tkC/tkF.length,rows:tkF,avg:avgCur(tkF)});return rows.map(function(r){return Object.assign({},r,{color:T.primary})}).sort(function(a,b){return a.cpf-b.cpf})},[all,subscriptions,fullReg,costYr,T.primary,avgCur]);
  var platRankPlat=useMemo(function(){var now=getNowYM();var src=costYr==="All"?all:all.filter(function(e){return e.date.indexOf(costYr)===0});var pm={};paidPlatTags.forEach(function(pt){var dn=getDn(pt,fullReg);if(!pm[dn])pm[dn]={films:[],cost:0};src.filter(function(e){if(e.tags.indexOf(pt)===-1)return false;return subscriptions.some(function(sub){if(sub.platforms.indexOf(pt)===-1)return false;return sub.periods.some(function(pr){if(!pr.from)return false;return e.date.slice(0,7)>=pr.from&&e.date.slice(0,7)<=(pr.to||now)})})}).forEach(function(e){if(pm[dn].films.indexOf(e)===-1)pm[dn].films.push(e)})});subscriptions.forEach(function(sub){sub.platforms.forEach(function(pt){if(pt==="_theater_sub")return;var dn=getDn(pt,fullReg);if(!pm[dn])return;var sc=0;sub.periods.forEach(function(pr){if(!pr.from||!pr.price)return;var to=pr.to||now;if(costYr!=="All"){var yS=costYr+"-01",yE=costYr+"-12",eF=pr.from>yS?pr.from:yS,eT=to<yE?to:yE;if(eF>eT)return;sc+=mBt(eF,eT)*pr.price}else{sc+=mBt(pr.from,to)*pr.price}});var ac=src.filter(function(e){return e.tags.some(function(t){return sub.platforms.indexOf(t)!==-1})&&sub.periods.some(function(pr){if(!pr.from)return false;return e.date.slice(0,7)>=pr.from&&e.date.slice(0,7)<=(pr.to||now)})}).length;if(ac>0){var pc=pm[dn].films.filter(function(e){return sub.periods.some(function(pr){if(!pr.from)return false;return e.date.slice(0,7)>=pr.from&&e.date.slice(0,7)<=(pr.to||now)})}).length;pm[dn].cost+=(pc/ac)*sc}})});var subThF=src.filter(function(e){var vn=gV(e.tags,fullReg);return vn&&getCat(vn,fullReg)==="sub_venue"&&isSubCovAt(e.date,subscriptions)});var subThC=0;subscriptions.forEach(function(sub){if(sub.platforms.indexOf("_theater_sub")===-1)return;sub.periods.forEach(function(pr){if(!pr.from||!pr.price)return;var to=pr.to||now;if(costYr!=="All"){var yS=costYr+"-01",yE=costYr+"-12",eF=pr.from>yS?pr.from:yS,eT=to<yE?to:yE;if(eF>eT)return;subThC+=mBt(eF,eT)*pr.price}else{subThC+=mBt(pr.from,to)*pr.price}})});if(subThF.length>0&&subThC>0)pm["Sub Theaters"]={films:subThF,cost:subThC};var tkF=[],tkC=0;src.forEach(function(e){var vn=gV(e.tags,fullReg);if(!vn)return;var cat=getCat(vn,fullReg);if(cat==="indie_venue"||(cat==="sub_venue"&&!isSubCovAt(e.date,subscriptions))){tkF.push(e);var p=gTP(e.tags,fullReg);if(p!==null)tkC+=p}});if(tkF.length&&tkC>0)pm["Theaters (per ticket)"]={films:tkF,cost:tkC};var rF=[],rC2=0;src.forEach(function(e){if(e.tags.some(function(t){return getCat(t,fullReg)==="platform_rental"})){rF.push(e);var p=gTP(e.tags,fullReg);if(p!==null)rC2+=p}});if(rF.length&&rC2>0)pm["Rental"]={films:rF,cost:rC2};return Object.keys(pm).filter(function(n){return pm[n].cost>0&&pm[n].films.length>0}).map(function(n){var d=pm[n];return{name:n,cost:d.cost,films:d.films.length,cpf:d.cost/d.films.length,rows:d.films,avg:avgCur(d.films),color:T.primary}}).sort(function(a,b){return a.cpf-b.cpf})},[all,subscriptions,fullReg,costYr,paidPlatTags,T.primary,avgCur]);
  var platRanking=rankMode==='sub'?platRankSub:platRankPlat;

  // ============================================================
  // SHARED INLINE STYLES
  // ============================================================
  var inputStyle={background:N.surface,border:'0.5px solid '+N.border,borderRadius:4,color:N.ink,padding:'6px 10px',fontSize:13,outline:'none'};
  var btnSecondary={background:'transparent',border:'0.5px solid '+N.borderStrong,borderRadius:4,color:N.inkSoft,padding:'4px 10px',fontSize:11,cursor:'pointer'};
  var btnPrimary={background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4,color:T.chartTextColor||NEUTRAL.paper,padding:'6px 14px',fontSize:12,fontWeight:500,cursor:'pointer'};

  var renderTagRow=function(t,showCheck){var e=fullReg[t]||{};return <div key={t} className="flex items-center gap-2 py-1" style={{borderBottom:'0.5px solid '+N.border}}>{showCheck&&<input type="checkbox" checked={!!tagSel[t]} onChange={function(){sTagSel(function(p){var n=Object.assign({},p);n[t]=!n[t];return n})}} style={{accentColor:T.primary}}/>}<div className="flex-1 text-xs truncate min-w-0" title={t} style={{color:N.inkSoft}}>{t}</div><div className="text-xs w-8 text-right shrink-0" style={{color:N.mutedSoft}}>{allTagCounts[t]||0}</div>{isAdmin?<select className="text-xs w-28 shrink-0" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4,color:N.inkSoft,padding:'2px 4px'}} value={e.cat||''} onChange={function(ev){doSetTag(t,ev.target.value)}}><option value="">—</option>{CATS.map(function(c){return <option key={c} value={c}>{CI[c].l}</option>})}</select>:<div className="text-xs w-28 shrink-0 text-right" style={{color:e.cat?N.inkSoft:N.mutedSoft}}>{e.cat?CI[e.cat].l:'—'}</div>}{isAdmin?<input className="text-xs w-28 shrink-0" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4,color:N.inkSoft,padding:'2px 4px'}} placeholder="Display name" value={e.dn||''} onChange={function(ev){doSetDn(t,ev.target.value)}}/>:<div className="text-xs w-28 shrink-0 text-right truncate" style={{color:N.muted}}>{e.dn||''}</div>}{e.cat==='language'&&(isAdmin?<input className="text-xs w-28 shrink-0" list="lang-parents" title="Counted as this language: set it when the tag is a dialect, e.g. isan → Thai" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4,color:N.inkSoft,padding:'2px 4px'}} placeholder="Dialect of…" value={e.parent||''} onChange={function(ev){doSetParent(t,ev.target.value)}}/>:<div className="text-xs w-28 shrink-0 text-right truncate" style={{color:N.muted}}>{e.parent?'→ '+e.parent:''}</div>)}</div>};
  // Suggestions for the "Dialect of" box: every language tag's display name.
  var langParentList=<datalist id="lang-parents">{Object.keys(fullReg).filter(function(t){return fullReg[t].cat==='language'}).map(function(t){return getDn(t,fullReg)}).filter(function(v,i,a){return a.indexOf(v)===i}).sort().map(function(v){return <option key={v} value={v}/>})}</datalist>;

  // Labels are not the ids. 'taste' cannot be renamed to 'ratings' in code without colliding
  // with the tag CATEGORY of the same name (getCat(t,reg)==='taste'), which is unrelated and
  // would take the tag registry with it. The id is internal; only the label is read. Likewise
  // 'yesmine' keeps its id: it doubles as the Letterboxd tag the tab is built from.
  var TABS_ALL=[{id:'overview',l:'Overview'},{id:'taste',l:'Ratings'},{id:'rankings',l:'Top 50'},{id:'yesmine',l:'Wifey'},{id:'costs',l:'Costs'},{id:'tags',l:'Tags'}];
  // Tags is the only fully private tab — it is a raw editing surface with nothing to
  // read. Everything else is public, including Costs: that tab already splits itself,
  // showing the spend cards and graphs to everyone while keeping the subscription
  // editor and the data-quality panel behind isAdmin.
  // Listed as a denylist deliberately: a tab added later is public unless named here.
  var PRIVATE_TABS=['tags'];
  var TABS=isAdmin?TABS_ALL:TABS_ALL.filter(function(t){return PRIVATE_TABS.indexOf(t.id)===-1});

  // One modal for every drill-down. Each panel just hands it a title and a list of films.
  var drillModal=<FilmList T={N} title={drill?drill.title:null} films={drill?drill.films:[]} onClose={function(){sDrill(null)}}/>;
  var costModal=<CostBreakdown T={N} data={costDrill} onClose={function(){sCostDrill(null)}}/>;
  var periodDialog=<PeriodDialog draft={perEdit} years={subYears}
    preview={function(d){return describePeriod(draftToPeriod(d)).text}}
    onChange={function(d){sPerEdit(d)}} onSave={savePeriod} onCancel={function(){sPerEdit(null)}}/>;

  // Edits save as you type, so this is a confirmation rather than a control -- but a failure DOES
  // need a control, because the write is gone and only a retry brings it back. Hence a button that
  // appears on failure and nowhere else, rather than a Save button that would imply the unsaved
  // state this editor deliberately does not have.
  var saveIndicator=(function(){
    if(!saveStatus)return <span className="text-xs" style={{color:N.mutedSoft}}>Saves as you type</span>;
    if(saveStatus.state==='saving')return <span className="text-xs" style={{color:N.muted}}>Saving{'\u2026'}</span>;
    if(saveStatus.state==='saved')return <span className="text-xs" style={{color:VIZ_GOOD}}>{'\u2713'} {saveStatus.label} saved {saveStatus.at.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</span>;
    return <span className="flex gap-2 items-center">
      <span className="text-xs" style={{color:NEG}}>{saveStatus.label} NOT saved: {saveStatus.msg}</span>
      <button onClick={function(){saveSubs(subscriptions)}} style={btnSecondary}>Retry</button>
    </span>;
  })();
  // The 50 ratings behind a point on the rolling average, newest first.
  var openDrillWindow=function(d){
    if(!d||d.i==null)return;
    openDrill('The '+inflation.w+' ratings up to '+d.date,inflation.rated.slice(Math.max(0,d.i-inflation.w+1),d.i+1).slice().reverse());
  };
  var openDrill=function(title,films){if(films&&films.length)sDrill({title:title,films:films})};

  // WHERE A MONTH'S MONEY WENT. The bar says 43 euros; this says which platform took it and what
  // was watched on each.
  //
  // The attribution deliberately mirrors monthlySpend() line for line, including one rule that
  // looks wrong in isolation: a ticket counts whenever a film carries a venue tag and a price,
  // even while a theatre subscription is active. platRankSub excludes those, because for a
  // cost-per-film ranking a covered visit is already paid for. Here the totals have to add up to
  // the bar directly above, and a breakdown that disagrees with the chart it explains is worse
  // than no breakdown -- so this follows the chart, not the ranking.
  //
  // A subscription appears even with no films against it. That is not an empty row, it is the
  // most useful thing on the panel: a month paid for and unused.
  // One handler on all three stacked segments: whichever you hit, the month is what you meant.
  var openMonth=function(d){var r=(d&&d.payload)||d;if(r&&r.ym)sCostDrill(monthBreakdown(r))};

  var monthBreakdown=useCallback(function(row){
    var ym=row.ym,groups=[];
    var mF=all.filter(function(e){return e.date.slice(0,7)===ym});

    subscriptions.forEach(function(sub){
      // Tracked separately from the cost, because a free trial covers a month at zero: keying on
      // cost alone dropped the subscription from the breakdown entirely and its films with it, so
      // a month spent watching on a trial showed nothing at all for that platform.
      var cost=0,covers=false;
      sub.periods.forEach(function(pr){
        if(!pr.from)return;
        var to=pr.to||getNowYM();
        if(ym>=pr.from&&ym<=to){covers=true;cost+=(Number(pr.price)||0)}
      });
      if(!covers)return;
      var films=mF.filter(function(e){
        if(sub.platforms.indexOf('_theater_sub')!==-1){
          var vn=gV(e.tags,fullReg);
          // Only where the pass actually paid. A visit to a pass venue that ALSO carries a price
          // had money spent on it beyond the pass, so the ticket group owns it -- otherwise the
          // film is listed under both and the pass's per-film figure counts a screening it did
          // not cover. Every film in this modal belongs to exactly one group.
          if(vn&&getCat(vn,fullReg)==='sub_venue'&&gTP(e.tags,fullReg)===null)return true;
        }
        return e.tags.some(function(t){return sub.platforms.indexOf(t)!==-1});
      });
      groups.push({kind:'Subscription',label:sub.name,amount:cost,films:withCur(films),
        note:!films.length?(cost?'nothing watched on it this month':'free this month, nothing watched on it')
          :cost?films.length+(films.length===1?' film, ':' films, ')+'\u20ac'+(cost/films.length).toFixed(2)+' each'
          :'free this month \u00b7 '+films.length+(films.length===1?' film':' films')});
    });

    var byVenue={},byRental={};
    mF.forEach(function(e){
      var vn=gV(e.tags,fullReg);
      if(vn){
        var pr=gTP(e.tags,fullReg);
        // A pass visit carries no price because the pass already paid. Left in, it appeared twice
        // -- once under the subscription that covers it, once as its own "Pathe Nantes, 7 visits,
        // 7 with no price recorded" at zero euros, which reads as missing data rather than as
        // included. It belongs under the subscription only.
        //
        // Skipping it cannot change the total: monthlySpend sums gTP, and gTP is null here, so
        // these contribute nothing either way. An unpriced visit anywhere ELSE is a genuine gap
        // and still shows, which is the whole point of keeping the two cases apart.
        var covered=pr===null&&getCat(vn,fullReg)==='sub_venue'&&isSubCovAt(e.date,subscriptions);
        if(!covered){
          var k=getDn(vn,fullReg);
          if(!byVenue[k])byVenue[k]={amount:0,films:[],unpriced:0};
          byVenue[k].films.push(e);
          if(pr!==null)byVenue[k].amount+=pr; else byVenue[k].unpriced++;
        }
      }
      var rt=null;
      e.tags.forEach(function(t){if(getCat(t,fullReg)==='platform_rental')rt=t});
      if(rt){
        var p2=gTP(e.tags,fullReg);
        var k2=getDn(rt,fullReg);
        if(!byRental[k2])byRental[k2]={amount:0,films:[],unpriced:0};
        byRental[k2].films.push(e);
        if(p2!==null)byRental[k2].amount+=p2; else byRental[k2].unpriced++;
      }
    });
    Object.keys(byVenue).sort().forEach(function(k){var g=byVenue[k];
      groups.push({kind:'Tickets',label:k,amount:g.amount,films:withCur(g.films),
        note:g.films.length+(g.films.length===1?' visit':' visits')+(g.unpriced?', '+g.unpriced+' with no price recorded':'')});
    });
    Object.keys(byRental).sort().forEach(function(k){var g=byRental[k];
      groups.push({kind:'Rental',label:k,amount:g.amount,films:withCur(g.films),
        note:g.films.length+(g.films.length===1?' rental':' rentals')+(g.unpriced?', '+g.unpriced+' with no price recorded':'')});
    });

    groups.sort(function(a,b){return b.amount-a.amount});
    return {label:MF[parseInt(ym.slice(5))-1]+' '+ym.slice(0,4),total:row.total,groups:groups};
  },[all,subscriptions,fullReg,withCur]);

  var themePickerModal=showPicker?<div style={{cursor:'pointer',position:'fixed',inset:0,background:'rgba(0,0,0,0.6)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:60,padding:'40px 20px',overflowY:'auto'}} onClick={function(){sShowPicker(false)}}><div style={{cursor:'default',background:N.surface,border:'1px solid '+N.borderStrong,borderRadius:4,padding:24,maxWidth:720,width:'100%',maxHeight:'90vh',overflowY:'auto'}} onClick={function(e){e.stopPropagation()}}><div className="flex justify-between items-baseline mb-4 pb-3" style={{borderBottom:'0.5px solid '+N.border}}><div><div style={{fontSize:9,letterSpacing:'0.22em',color:N.muted,textTransform:'uppercase'}}>Choose a theme</div><div style={{fontSize:18,fontWeight:500,color:N.ink,marginTop:4}}>{THEMES.length} cinematic themes</div></div><button onClick={function(){sShowPicker(false)}} style={btnSecondary}>{'\u2715'}</button></div><div className="grid grid-cols-2 md:grid-cols-3 gap-2">{THEMES.map(function(theme){var isActive=theme.id===themeId;var cp=THEME_COPY[theme.id]||{},fo=cp.fonts||{};var orn=theme.eye?'url('+theme.eye+') right 10px top 8px / auto 42% no-repeat, ':theme.spatter?'url('+theme.spatter+') right -14px top -10px / auto 75% no-repeat, ':theme.horizon?'url('+theme.horizon.src+') right -34px top 4px / auto 48% no-repeat, ':'';var bg=orn+(theme.scene?'linear-gradient(to right, rgba(0,0,0,0.5), rgba(0,0,0,0.2)), url('+theme.scene.src+') 30% bottom / cover no-repeat, '+(theme.heroBg||theme.paper):theme.frame?'url('+theme.frame+') center / 100% 100% no-repeat, '+theme.paper:theme.heroBg||(theme.gradient?'linear-gradient(135deg, '+theme.gradient[0]+' 0%, '+theme.gradient[1]+' 50%, '+theme.gradient[2]+' 100%)':theme.paper));var desc=theme.descriptorColor||theme.muted,fig=theme.metricColor||theme.primary,fill=theme.fillColor||theme.barColor||fig;var lbl=(cp.heroLabel||'Films logged').replace(/\{period\}\s*\u00b7\s*/,'').replace(/\{[^}]*\}/g,'');return <button key={theme.id} onClick={function(){pickTheme(theme.id)}} style={{background:bg,border:isActive?'2px solid '+T.primary:'0.5px solid '+theme.border,borderRadius:4,padding:theme.frame?'16px 32px':'10px 12px',cursor:'pointer',textAlign:'left',transition:'transform 0.1s',overflow:'hidden'}}><div style={{fontSize:9,letterSpacing:'0.15em',color:desc,textTransform:'uppercase',marginBottom:4,fontFamily:fontOf(fo.label||'sans'),whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{lbl}</div><div style={{fontSize:14,fontWeight:500,color:theme.ink,marginBottom:6,fontFamily:fontOf(fo.title||'sans'),whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',textShadow:theme.heroBg||theme.scene?'0 1px 3px rgba(0,0,0,0.35)':'none'}}>{theme.name}</div><div style={{display:'flex',gap:10,alignItems:'center'}}><div style={{fontSize:24,fontWeight:theme.figureWeight||600,color:fig,lineHeight:1,fontFamily:fontOf(theme.figureFont||FIGURE_FONT),fontVariantNumeric:'tabular-nums'}}>142</div><div style={{flex:1,height:4,borderRadius:2,background:'color-mix(in srgb, '+fill+' 25%, transparent)'}}><div style={{width:'38%',height:'100%',borderRadius:2,background:fill}}/></div></div></button>})}</div><div className="mt-4 pt-3 text-xs" style={{borderTop:'0.5px solid '+N.border,color:N.muted}}>The theme is locked once you pick one. Default loads first; click any other to switch.</div></div></div>:null;
  // Admin only. Lists the films TMDB has no director gender for, and a search to correct any other.
  var dirGRow=function(m){var tm=m.dir_fem===true?'TMDB: woman / NB among directors':m.dir_fem===false?'TMDB: men only':'TMDB: no answer';var mine=m.dir_fem_manual===true||m.dir_fem_manual===false;
    var pick=function(v){var on=m.dir_fem_manual===v;return {padding:'3px 8px',fontSize:11,borderRadius:4,cursor:'pointer',background:on?T.primary:'transparent',color:on?(T.chartTextColor||NEUTRAL.ink):N.inkSoft,border:'0.5px solid '+(on?T.primary:N.borderStrong)}};
    return <div key={m.title+'|||'+m.year} className="py-2 flex flex-wrap gap-2 items-center justify-between" style={{borderBottom:'0.5px solid '+N.border}}>
      <div style={{minWidth:0,flex:'1 1 220px'}}><div style={{fontSize:13,color:N.ink}}>{m.title} <span style={{color:N.muted}}>({m.year})</span></div>
        <div style={{fontSize:11,color:N.muted}}>{m.directors||'No director listed'} {'\u00b7'} {tm}{mine?' \u00b7 yours overrides it':''}</div></div>
      <div className="flex gap-1"><button onClick={function(){setDirFem(m,true)}} style={pick(true)}>Woman / NB among directors</button><button onClick={function(){setDirFem(m,false)}} style={pick(false)}>Men only</button>{mine&&<button onClick={function(){setDirFem(m,null)}} style={pick('x')}>Use TMDB</button>}</div>
    </div>};
  var dirHits=dirQ.trim().length<2?[]:(function(){var q=dirQ.trim().toLowerCase(),seen={},out=[];all.forEach(function(e){var k=e.name+'|||'+e.year;if(seen[k]||out.length>=12)return;seen[k]=1;var m=metaOf(filmMeta,e.name,e.year);if(m&&m.tmdb_id&&e.name.toLowerCase().indexOf(q)!==-1)out.push(m)});return out})();
  var dirGModal=showDirG&&isAdmin?<div style={{cursor:'pointer',position:'fixed',inset:0,background:'rgba(0,0,0,0.6)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:60,padding:'40px 20px'}} onClick={function(){sShowDirG(false)}}><div style={{cursor:'default',background:N.surface,border:'1px solid '+N.borderStrong,borderRadius:4,padding:24,maxWidth:680,width:'100%',maxHeight:'90vh',overflowY:'auto'}} onClick={function(e){e.stopPropagation()}}>
    <div className="flex justify-between items-baseline mb-3 pb-3" style={{borderBottom:'0.5px solid '+N.border}}><div><div style={{fontSize:9,letterSpacing:'0.22em',color:N.muted,textTransform:'uppercase'}}>Female Dir.</div><div style={{fontSize:18,fontWeight:500,color:N.ink,marginTop:4}}>Director gender</div></div><div className="flex gap-2 items-center">{saveStatus&&saveStatus.label==='Director gender'&&<span className="text-xs" style={{color:saveStatus.state==='error'?NEG:saveStatus.state==='saved'?VIZ_GOOD:N.muted}}>{saveStatus.state==='error'?'Not saved: '+saveStatus.msg:saveStatus.state==='saved'?'\u2713 Saved':'Saving\u2026'}</span>}<button onClick={function(){sShowDirG(false)}} style={btnSecondary}>{'\u2715'}</button></div></div>
    <div className="text-xs mb-3" style={{color:N.muted,lineHeight:1.5}}>Comes from TMDB: a film counts when at least one of its directors is a woman or non-binary. Answer for the films TMDB knows nothing about, or search for any film to correct it.</div>
    <div style={{fontSize:10,letterSpacing:'0.15em',color:N.muted,textTransform:'uppercase'}} className="mt-4 mb-1">{dirTodo.length?'TMDB has no answer for '+dirTodo.length+(dirTodo.length===1?' film':' films'):'Nothing to check'}</div>
    {dirTodo.map(dirGRow)}
    <div style={{fontSize:10,letterSpacing:'0.15em',color:N.muted,textTransform:'uppercase'}} className="mt-5 mb-1">Correct another film</div>
    <input value={dirQ} onChange={function(e){sDirQ(e.target.value)}} placeholder="Search a title" style={Object.assign({},inputStyle,{width:'100%',fontSize:12,padding:'6px 8px'})}/>
    {dirHits.map(dirGRow)}
  </div></div>:null;
  var pwModal=showPwModal?<div style={{cursor:'pointer',position:'fixed',inset:0,background:'rgba(26,26,26,0.4)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:50}} onClick={function(){sShowPwModal(false);sPwInput('');sPwErr('')}}><div style={{cursor:'default',background:N.surface,border:'1px solid '+N.borderStrong,borderRadius:4,padding:24,width:320}} onClick={function(e){e.stopPropagation()}}><div style={{fontSize:14,fontWeight:500,color:N.ink}}>Admin sign in</div><div className="mb-4 mt-1" style={{fontSize:11,color:N.muted,lineHeight:1.4}}>Supabase account. The server rejects writes without a session, so this is a real gate rather than a UI toggle.</div><input type="email" autoComplete="username" placeholder="Email" style={Object.assign({},inputStyle,{width:'100%',marginBottom:8})} value={pwEmail} onChange={function(e){sPwEmail(e.target.value);sPwErr('')}} onKeyDown={function(e){if(e.key==='Enter')handleLogin()}}/><input type="password" autoComplete="current-password" placeholder="Password" style={Object.assign({},inputStyle,{width:'100%',marginBottom:8})} value={pwInput} onChange={function(e){sPwInput(e.target.value);sPwErr('')}} onKeyDown={function(e){if(e.key==='Enter')handleLogin()}}/>{pwErr&&<div className="text-xs mb-2" style={{color:NEG}}>{pwErr}</div>}<div className="flex gap-2"><button onClick={handleLogin} disabled={pwBusy} style={Object.assign({},btnPrimary,{flex:1,opacity:pwBusy?0.5:1,cursor:pwBusy?'default':'pointer'})}>{pwBusy?'Signing in\u2026':'Sign in'}</button><button onClick={function(){sShowPwModal(false);sPwInput('');sPwErr('')}} style={Object.assign({},btnSecondary,{flex:1})}>Cancel</button></div></div></div>:null;

  // Cost view
  var renderCostCards=function(d,label){return <div className="space-y-3 mb-6"><div className="flex items-baseline gap-3 pb-2" style={{borderBottom:'0.5px solid '+N.border}}><div style={{fontSize:14,fontWeight:500,color:N.ink}}>{label}</div><div style={{fontSize:11,color:N.muted}}>{d.films} films</div></div><div className="grid grid-cols-3 md:grid-cols-5">
    <Stat T={N} label="Subscriptions" value={'\u20AC'+d.st.toFixed(0)} color={N.ink}/>
    <Stat T={N} label={'Tickets ('+d.tc+')'} value={'\u20AC'+d.tt.toFixed(2)} color={N.ink}/>
    <Stat T={N} label={'Rentals ('+d.rc+')'} value={'\u20AC'+d.rt.toFixed(2)} color={N.ink}/>
    <Stat T={N} label="Total" value={'\u20AC'+d.tot.toFixed(2)} color={N.ink}/>
    <Stat T={N} label="Per film" value={'\u20AC'+d.pf.toFixed(2)} color={N.ink} noBorder/>
  </div></div>};

  // Folded by default: this is an editing surface, not a reading one, and the numbers are
  // why the tab exists. Passed into costView so it lands BELOW the year filters instead of
  // above the whole view, where a form was the first thing on the page and the figures
  // started halfway down.
  var subsEditorCard=<div>
      <div className="p-4" style={cardSt}>
        <SectionHead T={N} title={<button onClick={function(){sShowSubs(function(v){return!v})}} style={{background:'transparent',border:'none',padding:0,cursor:'pointer',color:N.ink,font:'inherit'}}>{showSubs?'\u25BE':'\u25B8'} Subscription editor</button>} aside={showSubs?<div className="flex gap-2 items-center">{saveIndicator}<button onClick={function(){doUpSubs(function(p){return p.concat([{id:'s_'+Date.now(),name:'New',platforms:[],periods:[{from:'',to:'',price:0}]}])})}} style={btnPrimary}>+ Add</button></div>:null}/>
        {showSubs&&<div className="space-y-2">{subscriptions.map(function(sub){return <div key={sub.id} className="p-3" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4}}><div className="flex justify-between items-center"><span style={{fontSize:13,fontWeight:500,color:N.ink}}>{sub.name}</span><div className="flex gap-1"><button onClick={function(){sCostEs(costEs===sub.id?null:sub.id)}} style={btnSecondary}>{costEs===sub.id?'Close':'Edit'}</button>{/* Deleting a subscription takes every period with it and writes immediately, and this button
                sits one pixel from Edit -- which is exactly how one got deleted by accident. It now says
                what will be lost and waits for an answer. Terracotta because it is destructive: it used
                to wear the theme accent, the same green as Save, which is no way to dress a delete. */}
            <button onClick={function(){
              var n=(sub.periods||[]).length;
              var msg='Delete the subscription "'+sub.name+'"?\n\nThis also removes '+n+' period'+(n===1?'':'s')+' and cannot be undone.';
              if(confirm(msg)){doUpSubs(function(p){return p.filter(function(s){return s.id!==sub.id})});sCostEs(null)}
            }} style={{background:N.surfaceAlt,border:'0.5px solid '+NEG,borderRadius:4,color:NEG,padding:'4px 10px',fontSize:11}} title={'Delete '+sub.name}>{'\u00D7'}</button></div></div>
          {costEs===sub.id&&<div className="space-y-3 mt-3">
            <div className="flex gap-2 items-center"><label className="text-xs w-14" style={{color:N.muted}}>Name</label><input style={Object.assign({},inputStyle,{flex:1,fontSize:11,padding:'4px 6px'})} value={sub.name} onChange={function(e){var v=e.target.value;doUpSubs(function(p){return p.map(function(s){return s.id===sub.id?Object.assign({},s,{name:v}):s})})}}/></div>
            <div><label className="text-xs mb-1 block" style={{color:N.muted}}>Platforms (click to toggle)</label><div className="flex flex-wrap gap-1">{paidPlatTags.map(function(t){var isIn=sub.platforms.indexOf(t)!==-1;return <button key={t} onClick={function(){doUpSubs(function(p){return p.map(function(s){if(s.id!==sub.id)return s;var np=isIn?s.platforms.filter(function(x){return x!==t}):s.platforms.concat([t]);return Object.assign({},s,{platforms:np})})})}} style={isIn?{padding:'3px 8px',fontSize:11,fontWeight:500,color:T.chartTextColor||NEUTRAL.ink,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}:{padding:'3px 8px',fontSize:11,color:N.muted,background:'transparent',border:'0.5px solid '+N.border,borderRadius:4}}>{getDn(t,fullReg)}</button>})}<button key="_ts" onClick={function(){doUpSubs(function(p){return p.map(function(s){if(s.id!==sub.id)return s;var isIn=s.platforms.indexOf('_theater_sub')!==-1;var np=isIn?s.platforms.filter(function(x){return x!=='_theater_sub'}):s.platforms.concat(['_theater_sub']);return Object.assign({},s,{platforms:np})})})}} style={sub.platforms.indexOf('_theater_sub')!==-1?{padding:'3px 8px',fontSize:11,fontWeight:500,color:T.chartTextColor||NEUTRAL.ink,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}:{padding:'3px 8px',fontSize:11,color:N.muted,background:'transparent',border:'0.5px solid '+N.border,borderRadius:4}}>Theater pass</button></div></div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs" style={{color:N.muted}}>Periods</label>
                <button onClick={function(){sPerEdit(newDraft(sub,null))}} style={btnPrimary}>+ Add a period</button>
              </div>
              {/* Read-only. Editing happens in the dialog, which is the only way to reach a period
                  now -- so a period can no longer be left half-filled and silently ignored. */}
              {sub.periods.length===0&&<div className="text-xs py-1" style={{color:N.mutedSoft}}>No periods yet. Nothing is counted for this subscription until one is added.</div>}
              {sub.periods.map(function(pr,pi){var dsc=describePeriod(pr);return <div key={pi} className="flex gap-2 items-center justify-between py-1" style={{borderBottom:'0.5px solid '+N.border}}>
                <span className="text-xs truncate" style={{color:dsc.bad?VIZ_MARK:N.inkSoft}}>{dsc.text}</span>
                <span className="flex gap-1 shrink-0">
                  <button onClick={function(){sPerEdit(newDraft(sub,pi))}} style={btnSecondary}>Edit</button>
                  <button onClick={function(){if(confirm('Remove this period?\n\n'+dsc.text))doUpSubs(function(p){return p.map(function(s2){return s2.id===sub.id?Object.assign({},s2,{periods:s2.periods.filter(function(_,j){return j!==pi})}):s2})})}} style={btnSecondary} title="Remove this period">{'\u00D7'}</button>
                </span>
              </div>})}
            </div>
          </div>}
        </div>})}</div>}
      </div>
  </div>;

  var costView=function(editor){return <div className="space-y-6">
    {/* Every other year selector on the site uses the theme accent for the active year; this
        one was white, which read as a different kind of control. */}
    <div className="flex gap-2 items-center flex-wrap">
      <div className="flex gap-1 flex-wrap">{costYrs.map(function(y){return <button key={y} onClick={function(){sCostYr(y)}} style={costYr===y?{background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4,color:T.chartTextColor||NEUTRAL.ink,padding:'4px 10px',fontSize:11,fontWeight:500}:{background:'transparent',border:'0.5px solid '+N.border,borderRadius:4,color:N.muted,padding:'4px 10px',fontSize:11}}>{y}</button>})}</div>
      {/* Every figure below is a floor while this is non-zero: a theatre visit with no price tag
          contributes nothing to the totals, so the spend is understated by whatever those tickets
          cost. Stated on the tab rather than only in the admin panel. */}
      {noPriceCost.length>0&&<button onClick={function(){sShowNoPrice(function(v){return!v})}} className="ml-auto"
        style={{background:'transparent',border:'none',color:N.muted,padding:0,fontSize:11,cursor:'pointer',textDecoration:'underline',textUnderlineOffset:3}}
        title="These visits carry no price tag, so they add nothing to the totals below">
        {noPriceCost.length} {noPriceCost.length===1?'theatre visit':'theatre visits'} without a price
      </button>}
    </div>
    {showNoPrice&&noPriceCost.length>0&&<div className="p-3" style={{background:N.surface,border:'0.5px solid '+NEG,borderRadius:4}}>
      <div className="text-xs mb-2" style={{color:N.inkSoft}}>Not counted in any figure on this tab. Tag a price on these and the totals rise.</div>
      <div className="max-h-40 overflow-y-auto">{noPriceCost.map(function(e,i2){return <div key={i2} className="text-xs py-0.5 flex justify-between" style={{color:N.muted}}><span className="truncate mr-2">{e.name} <span style={{color:N.mutedSoft}}>({e.year})</span></span><span className="whitespace-nowrap" style={{color:N.mutedSoft}}>{e.date}</span></div>})}</div>
    </div>}
    {editor}
    {costYr==='All'?renderCostCards(allTimeTotals,'All Time'):costDataFilt.map(function(d){return <div key={d.yr}>{renderCostCards(d,d.yr)}</div>})}
    {/* PRICE AGAINST QUALITY — the ranked bar could only sort on cost, so the rating printed at
        the end of each row was a second column the eye had to carry. Both are axes now: cheap
        and good is the bottom right, and the crosshair is the median of each. */}
    {platRanking.length>0&&(function(){
      var pts=platRanking.filter(function(d){return d.cpf>0&&d.avg>0});
      var med=function(a){var s=a.slice().sort(function(x,y){return x-y});return s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2};
      var mx=pts.length?med(pts.map(function(d){return d.cpf})):0;
      var my=pts.length?med(pts.map(function(d){return d.avg})):0;
      var xs=pts.map(function(d){return d.cpf}),ys=pts.map(function(d){return d.avg});
      var xhi=pts.length?Math.max.apply(null,xs)*1.12:1;
      var ylo=pts.length?Math.max(0,Math.floor(Math.min.apply(null,ys)*4)/4-0.2):0;
      var yhi=pts.length?Math.min(5,Math.ceil(Math.max.apply(null,ys)*4)/4+0.2):5;
      return <div className="p-4" style={cardSt}>
        <SectionHead T={N} title="Price against quality" count={pts.length} aside={<button onClick={function(){sRankMode(function(v){return v==='sub'?'plat':'sub'})}} style={btnSecondary}>{rankMode==='sub'?'Per subscription':'Per platform'}</button>}/>
        <div className="text-xs mb-3" style={{color:N.muted}}>What each film cost across, how it was rated up. Bottom right is cheap and good; top left is dear and mediocre. The crosshair is the median of each. Dot size is the number of films. Click a dot for its films.</div>
        {pts.length<3?<div className="text-xs py-6 text-center" style={{color:N.mutedSoft}}>Not enough priced platforms to plot yet.</div>:<div>
          <div className="flex justify-between" style={{paddingLeft:48,paddingRight:26,fontSize:9,letterSpacing:'0.12em',textTransform:'uppercase',color:N.mutedSoft}}><span>Cheap · rated higher</span><span>Dear · rated higher</span></div>
          <ResponsiveContainer width="100%" height={320}>
            <ScatterChart margin={{top:18,right:24,bottom:24,left:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke={N.border}/>
              <XAxis type="number" dataKey="cpf" domain={[0,xhi]} tick={{fill:N.muted,fontSize:10}} tickFormatter={function(v){return '€'+v.toFixed(0)}} label={{value:'cost per film',position:'insideBottom',offset:-14,fill:N.mutedSoft,fontSize:10}}/>
              <YAxis type="number" dataKey="avg" domain={[ylo,yhi]} width={46} tick={{fill:N.muted,fontSize:10}} tickFormatter={function(v){return v.toFixed(1)}} label={{value:'average rating',angle:-90,position:'insideLeft',offset:16,fill:N.mutedSoft,fontSize:10}}/>
              <ZAxis dataKey="films" range={[60,420]}/>
              <Tooltip content={function(pp){if(!pp.active||!pp.payload||!pp.payload.length)return null;var d=pp.payload[0].payload;
                var cheap=d.cpf<=mx,good=d.avg>=my;
                return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11}}>
                  <div style={{color:N.ink,fontWeight:500}}>{d.name}</div>
                  <div style={{color:N.inkSoft,marginTop:2}}>{'€'}{d.cpf.toFixed(2)} a film {'·'} {d.avg.toFixed(2)}{'★'} {'·'} {d.films} films</div>
                  <div style={{color:N.muted,marginTop:2}}>{cheap&&good?'Cheap and good':cheap?'Cheap, and it shows':good?'Dear, but worth it':'Dear and mediocre'}</div>
                </div>}}/>
              <ReferenceLine x={mx} stroke={N.borderStrong} strokeDasharray="4 4"/>
              <ReferenceLine y={my} stroke={N.borderStrong} strokeDasharray="4 4"/>
              <Scatter data={pts} fill={VIZ_MARK} fillOpacity={0.78} cursor="pointer"
                onClick={function(d){var c=(d&&d.payload)||d;if(c&&c.rows)openDrill(c.name+' \u00b7 \u20ac'+c.cpf.toFixed(2)+' a film',withCur(c.rows))}}>
                <LabelList dataKey="name" position="top" offset={9} style={{fill:NEUTRAL.inkSoft,fontSize:10}}/>
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
          <div className="flex justify-between" style={{paddingLeft:48,paddingRight:26,fontSize:9,letterSpacing:'0.12em',textTransform:'uppercase',color:N.mutedSoft}}><span>Cheap · rated lower</span><span>Dear · rated lower</span></div>
        </div>}
      </div>;
    })()}
    {cpfData.length>1&&<div className="p-4" style={cardSt}><SectionHead T={N} title="The price of a film, over time"/><ResponsiveContainer width="100%" height={220}><LineChart data={cpfData}><CartesianGrid strokeDasharray="3 3" stroke={N.border}/><XAxis dataKey="q" tick={{fill:N.muted,fontSize:9}} angle={-45} textAnchor="end" height={50}/><YAxis tick={{fill:N.muted,fontSize:10}}/><Tooltip content={function(p){if(!p.active||!p.payload||!p.payload.length)return null;var d=p.payload[0].payload;return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11}}><div style={{color:N.ink,fontWeight:500}}>{d.period}</div><div style={{color:T.primary}}>{'\u20AC'}{d.cpf.toFixed(2)}/film</div><div style={{color:N.muted}}>{d.films} films {'\u00B7'} {'\u20AC'}{d.cost.toFixed(0)} spent</div></div>}}/><Line type="monotone" dataKey="cpf" stroke={T.primary} strokeWidth={2} dot={{fill:T.primary,r:2}}/></LineChart></ResponsiveContainer></div>}
    {monthlyFilt.length>3&&(function(){var sc=seriesColors();return <div className="p-4" style={cardSt}><SectionHead T={N} title="Monthly spend" aside={<span className="text-xs" style={{color:N.muted}}>click a month for its platforms</span>}/><ResponsiveContainer width="100%" height={250}><BarChart data={monthlyFilt}><CartesianGrid strokeDasharray="3 3" stroke={N.border}/><XAxis dataKey="m" tick={{fill:N.muted,fontSize:9}} angle={-45} textAnchor="end" height={50}/><YAxis tick={{fill:N.muted,fontSize:10}}/><Tooltip content={function(p){return <CostTip {...p} T={N}/>}}/><Bar dataKey="subs" name="Subscriptions" stackId="a" fill={sc[0]} stroke={NEUTRAL.surface} strokeWidth={2} cursor="pointer" onClick={openMonth}/><Bar dataKey="tickets" name="Tickets" stackId="a" fill={sc[1]} stroke={NEUTRAL.surface} strokeWidth={2} cursor="pointer" onClick={openMonth}/><Bar dataKey="rentals" name="Rentals" stackId="a" fill={sc[2]} stroke={NEUTRAL.surface} strokeWidth={2} cursor="pointer" onClick={openMonth}/></BarChart></ResponsiveContainer><div className="flex gap-4 mt-2 justify-center"><div className="flex items-center gap-1.5"><div style={{width:10,height:10,background:sc[0],borderRadius:4}}/><span className="text-xs" style={{color:N.muted}}>Subscriptions</span></div><div className="flex items-center gap-1.5"><div style={{width:10,height:10,background:sc[1],borderRadius:4}}/><span className="text-xs" style={{color:N.muted}}>Tickets</span></div><div className="flex items-center gap-1.5"><div style={{width:10,height:10,background:sc[2],borderRadius:4}}/><span className="text-xs" style={{color:N.muted}}>Rentals</span></div></div></div>})()}
  </div>};

  if(CONFIG_ERROR)return(<div style={{background:NEUTRAL.paper,color:NEUTRAL.ink,minHeight:'100vh',display:'flex',alignItems:'center',justifyContent:'center',padding:24,fontFamily:fontOf('sans')}}>
    <div style={{maxWidth:520,background:NEUTRAL.surface,border:'0.5px solid '+NEG,borderRadius:4,padding:24}}>
      <div style={{fontSize:15,fontWeight:500,marginBottom:8}}>This dashboard is not configured</div>
      <div style={{fontSize:13,color:NEUTRAL.inkSoft,lineHeight:1.6,marginBottom:14}}>{CONFIG_ERROR}. The app reads its Supabase connection from environment variables at build time, and this build had none.</div>
      <div style={{fontSize:12,color:NEUTRAL.muted,lineHeight:1.7}}>
        <div style={{marginBottom:6}}><strong style={{color:NEUTRAL.inkSoft}}>Running locally:</strong> copy <code>.env.example</code> to <code>.env</code> and fill it in.</div>
        <div><strong style={{color:NEUTRAL.inkSoft}}>Deployed:</strong> set both variables in the host's environment settings, then redeploy. Vite bakes them in at build time, so an existing build will not pick them up.</div>
      </div>
    </div>
  </div>);
  if(loading)return <div style={{background:N.paper,color:N.ink,minHeight:'100vh',display:'flex',alignItems:'center',justifyContent:'center'}}><div className="text-center"><div style={{fontSize:11,letterSpacing:'0.2em',color:N.muted,textTransform:'uppercase',marginBottom:8}}>Loading</div></div></div>;

  if(sI||(isAdmin&&!all.length))return(<div style={{background:N.paper,color:N.ink,minHeight:'100vh'}} className="p-4 md:p-10">{pwModal}{themePickerModal}{dirGModal}<div className="max-w-4xl mx-auto"><div className="flex justify-between items-baseline mb-6 pb-3" style={{borderBottom:'0.5px solid '+N.border}}><div><div style={{fontSize:10,letterSpacing:'0.2em',color:N.muted,textTransform:'uppercase'}}>Import</div><div style={{fontSize:24,fontWeight:500,marginTop:4,color:N.ink}}>Letterboxd export</div></div>{all.length>0&&<button onClick={function(){sSI(false)}} style={btnSecondary}>{'\u2190'} Back</button>}</div><div className="p-10 text-center mb-3" style={{border:'1px dashed '+N.borderStrong,borderRadius:4,background:N.surface}}><input type="file" webkitdirectory="" directory="" multiple className="hidden" id="folderPick" onChange={function(e){var files=e.target.files;if(!files||!files.length)return;var found={};for(var i=0;i<files.length;i++){var rp=files[i].webkitRelativePath||"";var parts=rp.split("/");var inLists=parts.length===3&&parts[1]==="lists";if(parts.length!==2&&!inLists)continue;var fn=parts[parts.length-1].toLowerCase();if(inLists){var by=fn.match(/first-time-watches-of-(\d{4})/);if(by){if(!found.yearBest)found.yearBest=[];found.yearBest.push({file:files[i],year:parseInt(by[1])})}}if(fn==="diary.csv")found.diary=files[i];if(fn==="reviews.csv")found.reviews=files[i];if(fn==="watchlist.csv")found.watchlist=files[i];if(fn==="ratings.csv")found.ratings=files[i];if(inLists&&fn.indexOf("top-50-all-time")!==-1){if(!found.top50)found.top50=[];found.top50.push(files[i])}}var status=[];if(found.diary)status.push("diary.csv");if(found.reviews)status.push("reviews.csv");if(found.watchlist)status.push("watchlist.csv");if(found.ratings)status.push("ratings.csv");if(found.top50)status.push(found.top50.length+" top 50 lists");if(found.yearBest)status.push(found.yearBest.length+" yearly first-watch lists");sIR({pipe:"",w:[],e:[],count:0,status:status});if(found.diary){var r1=new FileReader();r1.onload=function(ev){sCsv(ev.target.result)};r1.readAsText(found.diary)}if(found.reviews){var r2=new FileReader();r2.onload=function(ev){var revs=parseReviews(ev.target.result);var yr2={};revs.forEach(function(x){yr2[x.name+"|||"+x.year]=x.yRating});sYRatings(yr2);saveRevs(revs)};r2.readAsText(found.reviews)}if(found.ratings){var r4=new FileReader();r4.onload=function(ev){var rats=parseRatings(ev.target.result);sAllRatings(rats);saveRatings(JSON.stringify(rats))};r4.readAsText(found.ratings)}if(found.top50){found.top50.forEach(function(file){var r5=new FileReader();r5.onload=function(ev){var fn3=file.name.toLowerCase();var ym=fn3.match(/(\d{4})/);var listYr=ym?parseInt(ym[1]):new Date().getFullYear();if(fn3.indexOf("version")===-1&&fn3.indexOf("top-50-all-time")!==-1)listYr=new Date().getFullYear();var films=parseTop50(ev.target.result);if(films.length>0){saveTop50(listYr,films);sTop50s(function(p){var n=p.filter(function(x){return x.year!==listYr});n.push({year:listYr,films:films});return n.sort(function(a,b){return a.year-b.year})})}};r5.readAsText(file)})}if(found.yearBest){found.yearBest.forEach(function(yb){var r6=new FileReader();r6.onload=function(ev){var films=parseTop50(ev.target.result);if(films.length>0){saveYearBest(yb.year,films);sYearBest(function(p){var n=Object.assign({},p);n[yb.year]=films;return n})}};r6.readAsText(yb.file)})}if(found.watchlist){var r3=new FileReader();r3.onload=function(ev){var wl=parseWatchlist(ev.target.result);saveWl(wl)};r3.readAsText(found.watchlist)}}}/><label htmlFor="folderPick" className="cursor-pointer"><div style={{fontSize:13,color:N.inkSoft,marginBottom:4}}>Select your Letterboxd export folder</div><div style={{fontSize:11,color:N.muted}}>Automatically finds diary.csv, reviews.csv, watchlist.csv</div></label></div>{iR&&iR.status&&iR.status.length>0&&<div className="flex gap-2 mb-3">{iR.status.map(function(s,i){return <div key={i} className="text-xs px-2 py-1" style={{background:N.surface,border:'0.5px solid '+T.primary,borderRadius:4,color:T.primary}}>{s}</div>})}</div>}{csv&&<div className="text-xs mb-2" style={{color:T.primary}}>{csv.split("\n").length} diary lines loaded</div>}<div className="flex gap-2 mb-3"><button onClick={doImport} disabled={!csv.trim()} style={Object.assign({},btnPrimary,{opacity:csv.trim()?1:0.4})}>Parse & save diary</button></div><div className="text-xs mb-3" style={{color:N.muted}}>Or upload files individually:</div><div className="grid grid-cols-3 gap-2 mb-3"><div className="p-3 text-center" style={{border:'0.5px solid '+N.border,borderRadius:4,background:N.surface}}><input type="file" accept=".csv" className="hidden" id="csvFile" onChange={function(e){var file=e.target.files&&e.target.files[0];if(!file)return;var reader=new FileReader();reader.onload=function(ev){sCsv(ev.target.result);sIR(null)};reader.readAsText(file)}}/><label htmlFor="csvFile" className="cursor-pointer text-xs" style={{color:N.inkSoft}}>diary.csv</label></div><div className="p-3 text-center" style={{border:'0.5px solid '+N.border,borderRadius:4,background:N.surface}}><input type="file" accept=".csv" className="hidden" id="wlFile" onChange={function(e){var file=e.target.files&&e.target.files[0];if(!file)return;var reader=new FileReader();reader.onload=function(ev){var wl=parseWatchlist(ev.target.result);saveWl(wl)};reader.readAsText(file)}}/><label htmlFor="wlFile" className="cursor-pointer text-xs" style={{color:N.inkSoft}}>watchlist.csv</label></div><div className="p-3 text-center" style={{border:'0.5px solid '+N.border,borderRadius:4,background:N.surface}}><input type="file" accept=".csv" className="hidden" id="revFile" onChange={function(e){var file=e.target.files&&e.target.files[0];if(!file)return;var reader=new FileReader();reader.onload=function(ev){var revs=parseReviews(ev.target.result);var yr2={};revs.forEach(function(x){yr2[x.name+"|||"+x.year]=x.yRating});sYRatings(yr2);saveRevs(revs)};reader.readAsText(file)}}/><label htmlFor="revFile" className="cursor-pointer text-xs" style={{color:N.inkSoft}}>reviews.csv</label></div></div>{iR&&iR.count>0&&<div className="mt-4 space-y-3"><div className="p-3 text-sm" style={{background:N.surface,border:'0.5px solid '+T.primary,borderRadius:4,color:T.primary}}>{iR.count} diary entries</div>{!iR.e.length&&<button onClick={function(){sSI(false)}} style={btnPrimary}>{'\u2192'} Continue</button>}</div>}{iR&&iR.e&&iR.e.length>0&&<div className="p-4 mt-3" style={{background:N.surface,border:'0.5px solid '+T.primary,borderRadius:4}}>{iR.e.map(function(e,i){return <div key={i} className="text-xs" style={{color:T.primary}}>{e}</div>})}</div>}</div></div>);

  if(unclass>0&&isAdmin)return(<div style={{background:N.paper,color:N.ink,minHeight:'100vh'}} className="p-4 md:p-10">{pwModal}{themePickerModal}{dirGModal}{langParentList}<div className="max-w-5xl mx-auto"><div className="mb-6 pb-3" style={{borderBottom:'0.5px solid '+N.border}}><div style={{fontSize:10,letterSpacing:'0.2em',color:N.muted,textTransform:'uppercase'}}>Tag registry</div><div style={{fontSize:24,fontWeight:500,marginTop:4,color:N.ink}}>Classify tags</div><div className="mt-2 text-sm" style={{color:N.inkSoft}}>{unclass} unsorted.</div></div><div className="flex flex-wrap gap-2 mb-4 items-center"><input style={Object.assign({},inputStyle,{flex:1,minWidth:192})} placeholder="Filter..." value={tagSearch} onChange={function(e){sTagSearch(e.target.value)}}/>{tagSelCount>0&&<div className="flex items-center gap-2 px-3 py-1.5" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4}}><span className="text-xs" style={{color:N.inkSoft}}>{tagSelCount} sel</span><select className="text-xs" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4,color:N.inkSoft,padding:'2px 4px'}} value={bulkCat} onChange={function(e){sBulkCat(e.target.value)}}><option value="">Assign...</option>{CATS.map(function(c){return <option key={c} value={c}>{CI[c].l}</option>})}</select><button onClick={doBulkTag} disabled={!bulkCat} style={Object.assign({},btnPrimary,{padding:'2px 8px',fontSize:11,opacity:bulkCat?1:0.4})}>Apply</button><button onClick={function(){sTagSel({})}} className="text-xs" style={{color:N.muted}}>Clear</button></div>}<button onClick={function(){var n={};tagFiltered.forEach(function(t){n[t]=true});sTagSel(n)}} style={btnSecondary}>Select visible</button></div>{tagGrouped._un.length>0&&<div className="p-4 mb-4" style={{background:N.surface,border:'0.5px solid '+N.borderStrong,borderRadius:4}}><div className="mb-2" style={{fontSize:13,fontWeight:500,color:N.ink}}>Unsorted ({tagGrouped._un.length})</div><div className="space-y-0">{tagGrouped._un.map(function(t){return renderTagRow(t,true)})}</div></div>}{CATS.map(function(cat){var tags=tagGrouped[cat];if(!tags||!tags.length)return null;return <div key={cat} className="p-4 mb-3" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4}}><div style={{fontSize:13,fontWeight:500,color:N.inkSoft,marginBottom:8}}>{CI[cat].l} ({tags.length})</div><div className="space-y-0 max-h-64 overflow-y-auto">{tags.map(function(t){return renderTagRow(t,true)})}</div></div>})}</div></div>);

  if(!all.length&&!isAdmin)return(<div style={{background:N.paper,color:N.ink,minHeight:'100vh',display:'flex',alignItems:'center',justifyContent:'center'}}>{pwModal}{themePickerModal}{dirGModal}<div className="text-center"><div style={{fontSize:11,letterSpacing:'0.2em',color:N.muted,textTransform:'uppercase',marginBottom:12}}>Awaiting data</div><button onClick={function(){sShowPwModal(true)}} style={btnSecondary}>Admin</button></div></div>);

  var tagGroupedDash={};CATS.forEach(function(c){tagGroupedDash[c]=[]});tagAllSorted.filter(function(t){return!tagSearch||t.indexOf(tagSearch.toLowerCase())!==-1}).forEach(function(t){var c=fullReg[t]&&fullReg[t].cat;if(c&&tagGroupedDash[c])tagGroupedDash[c].push(t)});

  // ============================================================
  // HEADER + YEAR SELECTOR (used by all tabs)
  // ============================================================
  var copyCtx={period:yr==='All'?'All time':yr,year:yr==='All'?String(new Date().getFullYear()):yr,total:stats.total,n:yoy&&yoy.films!=null?fY(yoy.films,'abs')||'':'',d:yoy&&yoy.films!=null?Math.round(yoy.films):null};
  var fontLabel=fontOf((T.fonts&&T.fonts.label)||'sans');
  var copyHeroLabel=applyCopy((T.copy&&T.copy.heroLabel)||'Films logged',copyCtx);
  var copyHeroSuffix=applyCopy((T.copy&&T.copy.heroSuffix)||'{n|more|less} than '+(yr==='All'?'last year':String(parseInt(yr)-1)),copyCtx);

  return(<TouchCtx.Provider value={touch}><div style={{background:N.paper,color:N.ink,minHeight:'100vh',fontFeatureSettings:'"ss01","cv01"',fontFamily:fontOf('sans')}} className="px-4 md:px-10 py-6 md:py-10"><style>{ANIM_CSS}</style>{pwModal}{themePickerModal}{dirGModal}{drillModal}{costModal}{periodDialog}<div className="max-w-6xl mx-auto">

    {/* PAGE TITLE -- one line, so the page has a top to its hierarchy without giving back the room
        the old masthead took. The right side says how fresh the data is: when the diary was last
        imported, and the date of the latest film in it, which is what "up to date" means here. */}
    {(function(){
      var lastLog=all.length?all.reduce(function(m,e){return e.date>m?e.date:m},''):null;
      var fmtD=function(iso){var p=iso.slice(0,10).split('-').map(Number);return MS[p[1]-1]+' '+p[2]+(p[0]!==new Date().getFullYear()?', '+p[0]:'')};
      var ago=null;if(pipeAt){var d=Math.floor((Date.now()-new Date(pipeAt).getTime())/864e5);ago=d<=0?'today':d===1?'yesterday':d<30?d+' days ago':fmtD(pipeAt)}
      return <div className="flex items-center justify-between gap-x-4 gap-y-1 flex-wrap mb-4">
        <a className="lb-link flex items-center gap-3" href="https://letterboxd.com/Rhobz37/" target="_blank" rel="noopener noreferrer" title="Babylonian on Letterboxd" style={{color:"inherit",textDecoration:"none"}}>
          <Avatar src={AVATAR_SRC} size={40} ring={T.primary}/>
          <h1 style={{margin:0,fontSize:24,fontWeight:600,letterSpacing:'-0.02em',color:N.ink,fontFamily:fontOf((T.fonts&&T.fonts.title)||'sans'),lineHeight:1.15}}>{(T.copy&&T.copy.siteTitle)||'Babylonian’s Letterboxd'}</h1>
        </a>
        {(ago||lastLog)&&<div style={{fontSize:11,color:N.muted}} title={pipeAt?'Diary imported '+new Date(pipeAt).toLocaleString():undefined}>
          {ago&&<span>Updated {ago}</span>}{ago&&lastLog&&<span style={{color:N.mutedSoft}}> {'·'} </span>}{lastLog&&<span>latest film logged {fmtD(lastLog)}</span>}
        </div>}
      </div>})()}

    {/* NAV — tabs and controls share one row. They were two stacked rows with their own
        borders and margins, costing ~50px before any content for what is a single band of
        chrome. Tabs sit on the border so their active underline meets it; the controls are
        pushed right with ml-auto and wrap underneath only on narrow screens. */}
    <div className="flex items-end gap-2 mb-5 flex-wrap" style={{borderBottom:'0.5px solid '+N.border}}>
      <div className="flex gap-0 flex-wrap">{TABS.map(function(t){var active=tab===t.id;
        // A badge on the tab, the way an app signals something waiting. Only Costs carries one,
        // and only while theatre visits are missing a price -- those contribute nothing to any
        // total, so the whole tab reads low until they are tagged. Raised to the cap height so
        // it sits beside the word rather than on it.
        var badge=t.id==='costs'&&dq.nP.length>0;
        return <button key={t.id} onClick={function(){sTab(t.id);cls()}} title={badge?dq.nP.length+' theatre visits have no price yet, so the totals there are a floor':undefined} style={{padding:'8px 14px',fontSize:12,fontWeight:active?500:400,color:active?T.primary:N.muted,background:'transparent',border:'none',borderBottom:active?'1.5px solid '+T.primary:'1.5px solid transparent',marginBottom:-1,cursor:'pointer',letterSpacing:'0.02em'}}>{t.l}{badge&&<span style={{display:'inline-block',width:6,height:6,borderRadius:'50%',background:T.primary,marginLeft:5,verticalAlign:'top',marginTop:1}}/>}</button>})}</div>
      <div className="flex items-center gap-2 ml-auto" style={{paddingBottom:6}}>
        <button onClick={function(){sShowPicker(true)}} style={btnSecondary}>{'\u25BE '}{T.name}</button>
        {/* One icon for everything admin. Signed out it opens the sign-in; signed in it drops a
            menu, and a dot on the icon says something in it is waiting (films to check). */}
        <div style={{position:'relative'}}>
          <button onClick={function(){if(isAdmin)sAdminMenu(function(v){return!v});else sShowPwModal(true)}} aria-label={isAdmin?'Admin menu':'Admin sign in'} title={isAdmin?'Admin':'Admin sign in'} style={Object.assign({},btnSecondary,{padding:'5px 8px',display:'flex',alignItems:'center',position:'relative',color:isAdmin?T.primary:btnSecondary.color,border:'0.5px solid '+(isAdmin?T.primary:N.borderStrong)})}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            {isAdmin&&dirTodo.length>0&&<span style={{position:'absolute',top:-3,right:-3,width:8,height:8,borderRadius:4,background:T.primary}}/>}
          </button>
          {isAdmin&&adminMenu&&<div style={{position:'fixed',inset:0,zIndex:40}} onClick={function(){sAdminMenu(false)}}/>}
          {isAdmin&&adminMenu&&<div style={{position:'absolute',right:0,top:'calc(100% + 6px)',zIndex:41,minWidth:200,background:N.surface,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:4,boxShadow:'0 8px 24px rgba(0,0,0,0.3)'}}>
            {[{l:'Import',f:function(){sSI(true)}},{l:'Directors',n:dirTodo.length,f:function(){sShowDirG(true)}},{l:'Sign out',f:doSignOut}].map(function(it){return <button key={it.l} onClick={function(){sAdminMenu(false);it.f()}} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,width:'100%',textAlign:'left',padding:'7px 10px',fontSize:12,color:N.ink,background:'transparent',border:'none',borderRadius:3,cursor:'pointer'}} onMouseEnter={function(e){e.currentTarget.style.background=N.surfaceAlt}} onMouseLeave={function(e){e.currentTarget.style.background='transparent'}}>
              <span>{it.l}</span>{it.n?<span style={{fontSize:10,padding:'1px 6px',borderRadius:8,background:T.primary,color:T.chartTextColor||NEUTRAL.ink}}>{it.n} to check</span>:null}</button>})}
          </div>}
        </div>
      </div>
    </div>

    {unclass>0&&!isAdmin&&<div className="p-3 mb-4 text-xs" style={{background:N.surface,border:'0.5px solid '+T.primary,borderRadius:4,color:T.secondary}}>{unclass} tags unclassified.</div>}

    {/* FILTER BAR */}
    {/* Only the tabs whose figures actually move with the filter. Rankings reads the yearly
        Top 50 snapshots rather than the diary, so a year selector there was a control that
        looked live and did nothing. 'ratings' and the rest were ids that stopped existing. */}
    {['overview','yesmine','taste'].indexOf(tab)!==-1&&<div className="flex flex-wrap items-center gap-3 mb-6">
      <div className="flex gap-1 flex-wrap">{yrs.map(function(y){var active=yr===y;return <button key={y} onClick={function(){sYr(y);cls()}} style={active?{padding:'4px 10px',fontSize:11,fontWeight:500,color:T.chartTextColor||NEUTRAL.ink,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}:{padding:'4px 10px',fontSize:11,color:N.muted,background:'transparent',border:'0.5px solid '+N.border,borderRadius:4}}>{y}</button>})}</div>
      <button onClick={function(){sIRW(function(v){return!v});cls()}} style={iRW?{padding:'4px 10px',fontSize:11,color:N.muted,background:'transparent',border:'0.5px solid '+N.border,borderRadius:4}:{padding:'4px 10px',fontSize:11,fontWeight:500,color:N.paper,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}}>{iRW?'Excl. rewatches':'Incl. rewatches'}</button>
      {/* Logged is the one way this dashboard counts films. Rated-only films are an opt-in, on the
          Ratings tab alone, and only over the whole diary: a year or a range selects by watch date,
          which they do not have, so the chip is not offered there rather than offered and inert. */}
      {tab==='taste'&&ratSec==='taste'&&wholeDiary&&unloggedRated.length>0&&<button onClick={function(){sPop(function(v){return v==='rated'?'logged':'rated'})}}
        title={'Add the '+unloggedRated.length+' films rated on Letterboxd but never logged in the diary'}
        style={pop==='rated'?{padding:'4px 10px',fontSize:11,fontWeight:500,color:N.paper,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}:{padding:'4px 10px',fontSize:11,color:N.muted,background:'transparent',border:'0.5px dashed '+N.borderStrong,borderRadius:4}}>
        {pop==='rated'?'\u2713 ':'+ '}{unloggedRated.length} rated, never logged</button>}
      <div className="flex items-center gap-1"><input type="date" style={Object.assign({},inputStyle,{fontSize:11,padding:'4px 6px'})} value={dateFrom} onChange={function(e){sDateFrom(e.target.value)}}/><span className="text-xs" style={{color:N.mutedSoft}}>{"\u2192"}</span><input type="date" style={Object.assign({},inputStyle,{fontSize:11,padding:'4px 6px'})} value={dateTo} onChange={function(e){sDateTo(e.target.value)}}/>{(dateFrom||dateTo)&&<button onClick={function(){sDateFrom('');sDateTo('')}} className="text-xs" style={{color:N.muted}}>{"\u2715"}</button>}</div>
    </div>}

    <TabErrorBoundary key={tab}>
    {/* ===== OVERVIEW ===== */}
    {tab==='overview'&&<div className="space-y-10">

      {/* HERO */}
      <div className={T.frame?'relative '+(T.framePad||'px-[44px] pt-[88px] pb-[60px] md:px-[84px] md:pt-[52px] md:pb-[46px]'):T.scene?'relative px-[22px] pb-[20px] pt-0 md:pt-[20px] md:pl-[14%]':'relative'} style={{background:T.heroBg||(T.gradient?'linear-gradient(135deg, '+T.gradient[0]+' 0%, '+T.gradient[1]+' 50%, '+T.gradient[2]+' 100%)':'transparent'),borderRadius:T.heroRadius!=null?T.heroRadius:4,padding:T.frame||T.scene?undefined:T.stripe?'20px 22px 20px 66px':T.rain?'20px 22px 20px 92px':'20px 22px',border:T.frame?'none':T.heroBorder||(T.gradient?'0.5px solid '+T.border:'none'),overflow:'hidden'}}>
        {/* A softened picture behind the whole card: blurred so it reads as light and colour
            rather than detail, with a wash on top that keeps the text in front of it. The blur is
            scaled out past the edges so it does not fade to the card's colour at the border. */}
        {T.heroImg&&<div aria-hidden="true" style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none',zIndex:0}}>
          <div style={{position:'absolute',inset:-(T.heroImg.blur||0)*2,backgroundImage:'url('+T.heroImg.src+')',backgroundSize:'cover',backgroundPosition:'center',filter:T.heroImg.blur?'blur('+T.heroImg.blur+'px)':undefined}}/>
          {T.heroImg.wash&&<div style={{position:'absolute',inset:0,background:T.heroImg.wash}}/>}
        </div>}
        {T.bgImage&&<div style={{position:'absolute',inset:0,backgroundImage:'url('+T.bgImage+')',backgroundSize:T.bgImageSize||'cover',backgroundPosition:T.bgImagePosition||'center',backgroundRepeat:T.bgImageRepeat||'no-repeat',opacity:T.bgImageOpacity||0.18,mixBlendMode:T.bgImageBlend||'normal',pointerEvents:'none',zIndex:0}}/>}
        {T.heroImage&&<div style={{position:'absolute',top:'10%',left:'10%',width:'60%',height:'80%',backgroundImage:'url('+T.heroImage+')',backgroundSize:'contain',backgroundPosition:T.heroImagePosition||'left center',backgroundRepeat:'no-repeat',opacity:T.heroImageOpacity||0.35,mixBlendMode:T.heroImageBlend||'normal',pointerEvents:'none',zIndex:0}}/>}
        {/* ORNAMENTAL FRAME as a 9-slice: the four corners are drawn at a fixed size and only the
            plain band between them repeats, so one square image frames the card at any width
            without stretching an ornament. 'fill' lays the image's own paper under the stats. */}
        {T.frame?<div style={{position:'absolute',inset:0,pointerEvents:'none',zIndex:0,borderStyle:'solid',borderWidth:T.frameWidth,
          borderImage:'url('+T.frame+') '+T.frameSlice+' fill / '+T.frameWidth+'px / 0 '+(T.frameRepeat||'round')}}/>:T.horizon||T.heroBg||T.rain?null:<ThemeOrnament T={T}/>}
        {/* The poster's black stripe, set in from the edge, and one spray of blood in the corner:
            flat layers under the stats. The spatter is mirrored into the top-left corner, the one
            stretch of the card no figure sits in at any width, so it never lies under text. */}
        {T.rain&&<div style={{position:'absolute',left:0,top:0,bottom:0,width:66,overflow:'hidden',pointerEvents:'none',zIndex:0,
          WebkitMaskImage:'linear-gradient(to right, #000 60%, transparent)',maskImage:'linear-gradient(to right, #000 60%, transparent)'}}><MatrixRain color={T.rain}/></div>}
        {/* THE SCENE: one wide photograph framed for this card -- lighthouse pressed to the left
            edge, a siren to the right, shore along the bottom, open sky in the middle where the
            figures sit. The card keeps its usual size: the photo is made at the card's own
            proportions, and the figures are inset to clear the lighthouse and the siren. On
            phones it runs as a banner across the top. THE LIGHT turns from the lamp: every few
            seconds the beam swings round toward us -- a wedge of light widens across the sky and
            the lamp flares -- then turns away. Both run under the figures (zIndex 0) and stay
            still for anyone who asks their system for reduced motion. */}
        {/* The photo is anchored bottom-left and covers the card, so its drawn width is the larger
            of the card's width and its height times the photo's ratio; the lamp's place in the
            photo maps through that (container units), wherever the card's height lands. */}
        {T.scene&&<div aria-hidden="true" className="hidden md:block" style={{position:'absolute',inset:0,pointerEvents:'none',zIndex:0,overflow:'hidden',
          background:'linear-gradient(to bottom, rgba(12,12,14,0.30), rgba(12,12,14,0.10) 45%, rgba(12,12,14,0.25) 80%, rgba(12,12,14,0.40)), url('+T.scene.src+') left bottom / cover no-repeat',containerType:'size'}}>
          <div className="lh-beam" style={{position:'absolute',left:sceneLamp.x,top:sceneLamp.y,width:'90%',height:260,margin:'-130px 0 0 -6px',transformOrigin:'0% 50%',filter:'blur(7px)',
            animation:'lhbeam 9s ease-in-out infinite'}}>
            <div style={{position:'absolute',inset:0,clipPath:'polygon(0 45%, 100% 0, 100% 100%, 0 55%)',
              background:'linear-gradient(to right, rgba(255,246,222,0.5), rgba(255,246,222,0.16) 45%, transparent 85%)'}}/>
          </div>
          <div className="lh-beam" style={{position:'absolute',left:sceneLamp.x,top:sceneLamp.y,width:140,height:140,margin:'-70px 0 0 -70px',borderRadius:'50%',
            background:'radial-gradient(circle, rgba(255,250,235,0.85) 0%, rgba(255,240,205,0.35) 30%, transparent 70%)',
            animation:'lhflare 9s ease-in-out infinite'}}/>
        </div>}
        {T.scene&&<div aria-hidden="true" className="md:hidden -mx-[22px] mb-3" style={{aspectRatio:String(T.scene.ratio),pointerEvents:'none',
          background:'url('+T.scene.src+') center / cover no-repeat',
          WebkitMaskImage:'linear-gradient(to bottom, #000 80%, transparent)',maskImage:'linear-gradient(to bottom, #000 80%, transparent)'}}/>}
        {T.stripe&&<div style={{position:'absolute',left:18,top:0,bottom:0,width:24,background:T.stripe,pointerEvents:'none',zIndex:0}}/>}
        {T.spatter&&<div style={{position:'absolute',top:-24,left:-18,width:'min(180px, 30%)',aspectRatio:'1',transform:'scaleX(-1)',backgroundImage:'url('+T.spatter+')',backgroundSize:'contain',backgroundRepeat:'no-repeat',pointerEvents:'none',zIndex:0}}/>}
        {!T.frame&&!T.spatter&&!T.eye&&!T.horizon&&!T.heroBg&&!T.rain&&!(T.copy&&T.copy.strip)&&T.dots&&T.dots.length>=3&&<div style={{position:'absolute',top:14,right:18,display:'flex',gap:6,alignItems:'center',zIndex:2}}>
          <div style={{width:10,height:10,background:T.dots[0],borderRadius:'50%',boxShadow:T.glow?'0 0 8px '+T.dots[0]+'aa':'none'}}/>
          <div style={{width:7,height:7,background:T.dots[1],borderRadius:'50%'}}/>
          <div style={{width:5,height:5,background:T.dots[2],borderRadius:'50%'}}/>
        </div>}
        {/* A label strip across the top of the card, the way a box names its contents. */}
        {T.copy&&T.copy.strip&&<div className="flex justify-between gap-4 mb-5 pb-2" style={{position:'relative',zIndex:1,borderBottom:'1px solid '+heroDescriptorC,fontSize:10,letterSpacing:'0.2em',textTransform:'uppercase',fontWeight:600,color:heroDescriptorC,fontFamily:fontLabel}}>
          {T.copy.strip.map(function(t,i){return <span key={i}>{applyCopy(t,copyCtx)}</span>})}
        </div>}
        <div className="grid md:grid-cols-5 gap-x-8 gap-y-5 items-center" style={{position:'relative',zIndex:1}}>
          <div className="md:col-span-2 flex items-center gap-4">
            {/* A theme's watching eye takes the slot the avatar used to hold, beside the headline,
                so it is part of the layout rather than laid over it. 'lighten' drops the picture's
                own black into the card's black (eyeBlend). */}
            {T.eye&&<img src={T.eye} alt="" aria-hidden="true" className={T.eyeLarge?'h-[100px] md:h-[156px] w-auto':'h-[72px] md:h-[112px] w-auto'} style={{flex:'none',mixBlendMode:T.eyeBlend||'normal',display:'block'}}/>}
            {/* The headline figure, centred in the space left of the supporting figures. The avatar
                that stood beside it now sits by the page title, where an identity belongs. */}
            <div className="flex-1 text-center">
            <div style={{fontSize:10,letterSpacing:'0.22em',color:heroDescriptorC,textTransform:'uppercase',marginBottom:4,fontFamily:fontLabel}}>{copyHeroLabel}{/\{period\}/.test((T.copy&&T.copy.heroLabel)||'')||(T.copy&&T.copy.strip)?'':yr==='All'?' \u00b7 all time':' \u00b7 '+yr}</div>
            <div style={{fontSize:'clamp(54px, 7vw, 88px)',lineHeight:1,fontWeight:T.figureWeight||600,color:heroMetricC,letterSpacing:T.figureWeight?'0':'-0.035em',fontFamily:fontOf(T.figureFont||FIGURE_FONT),fontVariantNumeric:'tabular-nums',textShadow:T.glow?'0 0 24px '+T.glow+'66, 0 0 48px '+T.glow+'33':'none'}}>{stats.total}{T.copy&&T.copy.unit&&<span style={{fontSize:'0.2em',letterSpacing:'0.16em',textTransform:'uppercase',marginLeft:'0.4em',fontFamily:fontLabel,fontWeight:600}}>{T.copy.unit}</span>}</div>
            {/* Hours is the headline in another unit, so it is the headline's subtitle rather than a
                tile of its own. Days makes it something you can picture. Films with no runtime in
                film_metadata sit out; the hover note says how many and gives the average. */}
            {dirStats.totalH>0&&<div title={(dirStats.avgRun?hm(dirStats.avgRun)+' average · ':'')+dirStats.rtCount+' of '+dirStats.rtTotal+' watches have a runtime'+(dirStats.rtTotal>dirStats.rtCount?'; the other '+(dirStats.rtTotal-dirStats.rtCount)+' are left out':'')}
              style={{fontSize:12.5,color:heroSubC,fontFamily:fontLabel,marginTop:8,fontVariantNumeric:'tabular-nums'}}>
              {dirStats.totalH.toLocaleString()} hours {'·'} {Math.round(dirStats.totalH/24)} days of film</div>}
            {yoy&&yoy.films!=null&&<div style={{fontSize:12,color:heroSubC,fontFamily:fontLabel,marginTop:3,opacity:0.8}}>{copyHeroSuffix}</div>}
            </div>
          </div>
          {/* The viewing profile: four shares of the same watches on one 0-100% scale, so they
              compare at a glance. "With friends" means at least one companion tag, Yesmine
              included. With a year or a range selected each bar carries a tick at its all-time
              share, and a key under the row says so. Rewatches has no tick while rewatches are
              excluded: the share is zero by construction, not by habit. Each figure opens a ranked
              card on hover (or tap) with what is behind it. */}
          <div className="md:col-span-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-5">
            {[{label:'With friends',count:stats.fr,base:100-statsAll.alone,title:'Who with',rows:heroBreak.friends},
              {label:'Theater',count:stats.th,base:statsAll.th,title:'Which theaters',rows:heroBreak.venues},
              {label:'Foreign',count:stats.fo,base:statsAll.fo,title:'Which languages',rows:heroBreak.foreign},
              {label:'Rewatches',count:stats.rw,base:iRW?statsAll.rw:null,title:wholeDiary?'Most seen':'Most seen, all time',rows:heroBreak.rewatched,split:wholeDiary?null:yr!=='All'?'in '+yr:'in these dates'}
            ].map(function(m){return <HeroMeter key={m.label} label={m.label} count={m.count} total={stats.total} title={m.title} breakdown={m.rows} splitLabel={m.split}
              base={wholeDiary?null:m.base}
              figFont={T.figureFont} figWeight={T.figureWeight} cLabel={heroDescriptorC} cMetric={heroMetricC} cSub={heroSubC} cFill={T.fillColor||T.primary} cTick={T.tickColor} rule={T.meterRule}
              cTrack={'color-mix(in srgb, '+heroDescriptorC+' 28%, transparent)'}/>})}
          </div>
          {!wholeDiary&&<div className="flex items-center gap-1.5 mt-3" style={{fontSize:10,color:heroDescriptorC}}>
            <span style={{display:'inline-block',width:2,height:10,borderRadius:1,background:T.tickColor||heroMetricC}}/>
            <span>your all-time average</span>
          </div>}
          </div>
        </div>
        {/* The card's one picture: films per month over whatever the filters select. Every bar
            sits at one strength -- no month is singled out. Hovering a bar raises it and prints its
            count above it, with the month named in the axis row; clicking opens its films below the
            card. That is the job the viewing calendar used to do, which is why it is gone. The
            longest binge rides along as a footnote -- a fun fact, not a KPI. */}
        {heroMonths.bars.length>1&&<div className={T.horizon?'mt-3':T.scene?'mt-5 pt-4 md:mr-[16%]':'mt-5 pt-4'} style={{position:'relative',zIndex:1,borderTop:T.horizon?'none':'0.5px solid color-mix(in srgb, '+heroDescriptorC+' 25%, transparent)'}}>
          {/* THE HORIZON as the divider: the black hole is a fixed-size picture in the middle, and
              its disc carries on to both edges as a drawn line of light that fades out, so the
              picture never stretches whatever the width. */}
          {T.horizon&&<div aria-hidden="true" className="relative h-[84px] md:h-[120px] mb-2">
            <div style={{position:'absolute',left:0,right:0,top:'calc('+(T.horizon.disk*100)+'% - 1px)',height:2,
              background:'linear-gradient(to right, transparent, rgba(255,214,160,0.55) 30%, rgba(255,240,215,0.95) 50%, rgba(255,214,160,0.55) 70%, transparent)',
              boxShadow:'0 0 10px rgba(242,170,100,0.45)'}}/>
            <img src={T.horizon.src} alt="" className="h-[84px] md:h-[120px] w-auto" style={{position:'absolute',left:'50%',top:0,transform:'translateX(-50%)',display:'block'}}/>
          </div>}
          <div className="flex items-baseline justify-between mb-1 gap-4 flex-wrap">
            <div style={{fontSize:9.5,letterSpacing:'0.14em',color:heroDescriptorC,textTransform:'uppercase',fontWeight:500}}>Films per month <span style={{textTransform:'none',letterSpacing:0,fontWeight:400,fontStyle:'italic',opacity:0.8}}>{'·'} click a month for its films</span></div>
            <div style={{fontSize:10.5,color:heroSubC}}>Longest binge <span style={{color:heroMetricC,fontWeight:600}}>{binge.streak} days</span> {'·'} {binge.range}</div>
          </div>
          <div className="flex items-end" onMouseLeave={function(){sHovM(null)}} style={{height:56,paddingTop:16,gap:heroMonths.bars.length>40?2:4}}>
            {heroMonths.bars.map(function(b){
              var sel=selHM&&(selHM.yr+'-'+String(selHM.mo+1).padStart(2,'0'))===b.k,on=hovM===b.k||sel,h=b.n?Math.max(b.n/heroMonths.max*100,6):0;
              return <div key={b.k} onMouseEnter={function(){sHovM(b.k)}}
                onClick={function(){if(!b.n)return;sSelHM(sel?null:{yr:b.k.slice(0,4),mo:parseInt(b.k.slice(5,7))-1})}}
                style={{flex:1,minWidth:2,height:'100%',position:'relative',display:'flex',alignItems:'flex-end',cursor:b.n?'pointer':'default'}}>
                {hovM===b.k&&<div style={{position:'absolute',left:'50%',transform:'translateX(-50%)',bottom:'calc('+h+'% + 3px)',fontSize:10.5,fontWeight:600,color:heroMetricC,fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap',pointerEvents:'none'}}>{b.n}</div>}
                <div style={{width:'100%',height:b.n?h+'%':2,background:b.n?(on&&T.barHot?T.barHot:T.barColor||T.primary):'color-mix(in srgb, '+heroDescriptorC+' 25%, transparent)',opacity:b.n?(on?1:T.barDim||0.55):1,borderRadius:2,outline:sel?'1px solid '+heroMetricC:'none',transition:'opacity 120ms'}}/>
              </div>})}
          </div>
          {/* The hovered month is named directly under its bar. The end labels give way when it
              would land on top of them, and near an edge the name anchors to that edge instead of
              centring, so it never spills out of the card. */}
          {(function(){var bs=heroMonths.bars,n=bs.length,hi=-1;for(var i=0;i<n;i++)if(bs[i].k===hovM)hi=i;
            var pos=hi<0?0:(hi+0.5)/n*100,nearL=hi>=0&&pos<12,nearR=hi>=0&&pos>88;
            return <div className="relative mt-1" style={{height:14,fontSize:9.5,color:heroDescriptorC,fontVariantNumeric:'tabular-nums'}}>
              {!nearL&&<span style={{position:'absolute',left:0}}>{bs[0].l}</span>}
              {!nearR&&<span style={{position:'absolute',right:0}}>{bs[n-1].l}</span>}
              {hi>=0&&<span style={{position:'absolute',whiteSpace:'nowrap',color:heroMetricC,fontWeight:500,
                left:nearR?'auto':(nearL?Math.max(0,pos-3)+'%':pos+'%'),right:nearR?Math.max(0,100-pos-3)+'%':'auto',
                transform:nearL||nearR?'none':'translateX(-50%)'}}>{bs[hi].l}</span>}
            </div>})()}
        </div>}
      </div>
      {selHM&&<FilmList T={N} title={MF[selHM.mo]+' '+selHM.yr} films={hmFilms} onClose={function(){sSelHM(null)}}/>}

      {/* WHAT WAS WATCHED -- posters, the one thing the numbers above cannot show. Recently watched
          ignores the filters on purpose (it is "lately", not "in 2024"), so it only shows over the
          whole diary, where nothing claims otherwise. */}
      {wholeDiary&&recent.length>0&&<div>
        <SectionHead T={N} title="Recently watched"/>
        <PosterRow films={recent} accent={T.primary}/>
      </div>}
      {bestOf.films.length>0&&<div>
        <SectionHead T={N} title={bestOf.kind==='top'?'Your top 10':bestOf.kind==='list'?'Best new watches of '+yr:'Best of '+(yr!=='All'?yr:'this period')}
          aside={<span className="text-xs" style={{color:N.muted}}>{bestOf.kind==='top'
            ?'from your Top 50 list, '+top50Evo.last
            :bestOf.kind==='list'?'from your list of '+bestOf.count+' first-time watches'
            :bestOf.fives+' film'+(bestOf.fives===1?'':'s')+' rated 5★'+(bestOf.films.some(function(f){return f.rating===4.5})?', then 4.5★':'')+(bestOf.films.some(function(f){return f.badge!=null})?' · numbers are Top 50 ranks':'')}</span>}/>
        <PosterRow films={bestOf.films} accent={T.primary}/>
      </div>}

      {/* THE PACE OF A YEAR -- one year in the accent colour, the rest in grey for context, and a
          title that states the answer instead of leaving it to be read off six coloured lines.
          The year in focus follows the year filter, or is the latest under All. The legend and its
          year chips are gone: the focus line is labelled at its end, and the tooltip names every
          year at the month under the cursor. */}
      {pace&&<div>
        <SectionHead T={N} title={pace.title} aside={<span className="text-xs" style={{color:N.muted}}>{pace.sub}</span>}/>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={cumData.data} margin={{top:8,right:48,bottom:0,left:0}}>
            <CartesianGrid strokeDasharray="3 3" stroke={N.border} vertical={false}/>
            <XAxis dataKey="month" tick={{fill:N.muted,fontSize:10}} tickLine={false}/>
            <YAxis tick={{fill:N.muted,fontSize:10}} width={36} tickLine={false} axisLine={false}/>
            <Tooltip content={function(p){if(!p.active||!p.payload||!p.payload.length)return null;
              var rows=p.payload.filter(function(x){return x.value!=null}).sort(function(a,b){return b.value-a.value});
              return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11,minWidth:120}}>
                <div style={{color:N.ink,fontWeight:500,marginBottom:4}}>By the end of {p.label}</div>
                {rows.map(function(x){var f=String(x.dataKey)===String(pace.fy);return <div key={x.dataKey} className="flex justify-between gap-4" style={{color:f?T.primary:N.inkSoft,fontWeight:f?600:400,fontVariantNumeric:'tabular-nums'}}><span>{x.dataKey}</span><span>{x.value}</span></div>})}
              </div>}}/>
            {cumData.years.filter(function(y){return y!==pace.fy}).map(function(y){return <Line key={y} type="monotone" dataKey={String(y)} stroke={N.borderStrong} strokeWidth={1.25} dot={false} activeDot={{r:3,fill:N.muted,stroke:'none'}} connectNulls={false} isAnimationActive={false}/>})}
            <Line key={pace.fy} type="monotone" dataKey={String(pace.fy)} stroke={T.primary} strokeWidth={2.75} dot={false} activeDot={{r:4,fill:T.primary,stroke:'none'}} connectNulls={false} isAnimationActive={false}
              label={function(lp){if(lp.index!==pace.lastIdx||lp.value==null)return null;return <text x={lp.x+8} y={lp.y} dy={4} fill={T.primary} fontSize={11} fontWeight={600}>{pace.fy}</text>}}/>
          </LineChart>
        </ResponsiveContainer>
      </div>}


    </div>}

    {/* ===== YESMINE ===== */}
    {tab==='yesmine'&&<div className="space-y-6">
      {/* This used to sit below the companions panels behind a divider, which is why it had a
          borderTop. It is the whole tab now, so it opens rather than interrupts. The friend
          breakdown that stood above it lives on the taste map's Friends set. */}
      <div>
        <div style={{fontSize:10,letterSpacing:'0.2em',textTransform:'uppercase',color:N.muted}}>Babylonian and Yesmine</div>
        <div className="text-xs mt-1" style={{color:N.mutedSoft}}>Films watched together, and the two sets of ratings</div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6" style={{borderTop:'0.5px solid '+N.border,borderBottom:'0.5px solid '+N.border}}>
        <Stat T={N} label="Films together" value={yStats.count} sub={yAnalysis.n+' with both ratings'}/>
        <Stat T={N} label="Babylonian's average" value={yAnalysis.n?yAnalysis.bAvg.toFixed(2)+'★':'—'} sub="on the paired films"/>
        <Stat T={N} label="Yesmine's average" value={yAnalysis.n?yAnalysis.yAvg.toFixed(2)+'★':'—'} sub="on the paired films"/>
        {/* r says whether the two rank films the same way; bias says whether one sits lower
            throughout. Both are needed — perfect agreement on order with a constant offset
            gives an r near 1 and a bias that is not zero. */}
        <Stat T={N} label="Correlation" value={yAnalysis.r!=null?yAnalysis.r.toFixed(2):'—'} sub={yAnalysis.r!=null?(yAnalysis.r>0.7?'strong agreement':yAnalysis.r>0.4?'moderate agreement':'weak agreement'):''}/>
        <Stat T={N} label="Bias" value={yAnalysis.n?(yAnalysis.bias>0?'+':'')+yAnalysis.bias.toFixed(2):'—'} sub={yAnalysis.n?(yAnalysis.bias<0?'Yesmine rates lower':'Yesmine rates higher'):''} color={Math.abs(yAnalysis.bias)>=0.1?VIZ_MARK:N.ink}/>
        <Stat T={N} label="Within ½★" value={yAnalysis.n?Math.round(yAnalysis.within/yAnalysis.n*100)+'%':'—'} sub={yAnalysis.within+' of '+yAnalysis.n+' films'} noBorder/>
      </div>

      {yAnalysis.n>=3&&<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* THE AGREEMENT PLOT — one dot per film. The diagonal is unanimity; distance from it is
            the size of the argument and the side says who liked it more. */}
        <div className="p-4" style={cardSt}>
          <SectionHead T={N} title="Two verdicts, one film" count={yAnalysis.n}/>
          <div className="text-xs mb-2" style={{color:N.muted}}>Babylonian across, Yesmine up. On the dashed line the two agreed exactly; above it Yesmine liked it more, below it Babylonian did. Bigger dots hold more films. Click a dot for its films.</div>
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{top:10,right:18,bottom:22,left:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke={N.border}/>
              <XAxis type="number" dataKey="x" domain={[0,5.5]} ticks={[1,2,3,4,5]} tick={{fill:N.muted,fontSize:10}} label={{value:'Babylonian',position:'insideBottom',offset:-12,fill:N.mutedSoft,fontSize:10}}/>
              <YAxis type="number" dataKey="y" domain={[0,5.5]} ticks={[1,2,3,4,5]} width={38} tick={{fill:N.muted,fontSize:10}} label={{value:'Yesmine',angle:-90,position:'insideLeft',offset:14,fill:N.mutedSoft,fontSize:10}}/>
              <ZAxis dataKey="n" range={[55,420]}/>
              <Tooltip content={function(pp){if(!pp.active||!pp.payload||!pp.payload.length)return null;var d=pp.payload[0].payload;return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11,maxWidth:240}}><div style={{color:N.ink,fontWeight:500}}>Babylonian {d.x}★ · Yesmine {d.y}★</div><div style={{color:N.muted,marginTop:2}}>{d.n} {d.n===1?'film':'films'}</div><div style={{color:N.inkSoft,marginTop:4}}>{d.names.slice(0,4).join(', ')}{d.names.length>4?' +'+(d.names.length-4)+' more':''}</div></div>}}/>
              <ReferenceLine segment={[{x:0.5,y:0.5},{x:5,y:5}]} stroke={N.borderStrong} strokeDasharray="4 4"/>
              <Scatter data={yAnalysis.cells} fill={VIZ_MARK} fillOpacity={0.72} cursor="pointer"
                onClick={function(d){var c=(d&&d.payload)||d;if(c&&c.films)openDrill('Babylonian '+c.x+'\u2605 \u00b7 Yesmine '+c.y+'\u2605',c.films)}}/>
            </ScatterChart>
          </ResponsiveContainer>
        </div>

        {/* THE SHAPE OF THE DISAGREEMENT — a mean gap of −0.20 could be everyone half a star
            apart or a handful of blazing rows. This says which. */}
        <div className="p-4" style={cardSt}>
          <SectionHead T={N} title="Size of the disagreement" aside={<span className="text-xs" style={{color:N.muted}}>{yAnalysis.same} exact ties</span>}/>
          <div className="text-xs mb-2" style={{color:N.muted}}>Yesmine's rating minus Babylonian's. Bars left of zero are films Babylonian rated higher ({yAnalysis.bHigher}), right are Yesmine ({yAnalysis.yHigher}). Click a bar for its films.</div>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={yAnalysis.dist}>
              <CartesianGrid strokeDasharray="3 3" stroke={N.border}/>
              {/* No axis title: it landed on top of the legend, and the caption above already
                  says the bars are Yesmine's rating minus Babylonian's. */}
              <XAxis dataKey="label" tick={{fill:N.muted,fontSize:10}} height={28}/>
              <YAxis tick={{fill:N.muted,fontSize:10}} width={34}/>
              <Tooltip content={function(pp){if(!pp.active||!pp.payload||!pp.payload.length)return null;var d=pp.payload[0].payload;return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11}}><div style={{color:N.ink,fontWeight:500}}>{d.count} {d.count===1?'film':'films'}</div><div style={{color:N.muted}}>{d.d===0?'rated identically':Math.abs(d.d)+'★ apart, '+(d.d>0?'Yesmine higher':'Babylonian higher')}</div></div>}}/>
              <Bar dataKey="count" radius={[3,3,0,0]} cursor="pointer"
                onClick={function(d){openDrill(d.d===0?'Rated identically':Math.abs(d.d)+'\u2605 apart \u00b7 '+(d.d>0?'Yesmine higher':'Babylonian higher'),d.films)}}>
                {yAnalysis.dist.map(function(d,i){return <Cell key={i} fill={d.d===0?NEUTRAL.mutedSoft:d.d>0?VIZ_SERIES[2]:VIZ_MARK}/>})}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="flex gap-4 mt-1 justify-center flex-wrap">
            <div className="flex items-center gap-1.5"><div style={{width:10,height:10,background:VIZ_MARK,borderRadius:4}}/><span className="text-xs" style={{color:N.muted}}>Babylonian higher</span></div>
            <div className="flex items-center gap-1.5"><div style={{width:10,height:10,background:NEUTRAL.mutedSoft,borderRadius:4}}/><span className="text-xs" style={{color:N.muted}}>tied</span></div>
            <div className="flex items-center gap-1.5"><div style={{width:10,height:10,background:VIZ_SERIES[2],borderRadius:4}}/><span className="text-xs" style={{color:N.muted}}>Yesmine higher</span></div>
          </div>
        </div>
      </div>}

      {/* WHERE THE TWO PART COMPANY — the bias broken out by genre, in the same diverging-bar
          form as the tag panel, because it answers the same shape of question. */}
      {yAnalysis.genres.length>0&&(function(){
        var gmax=Math.max.apply(null,yAnalysis.genres.map(function(g){return Math.abs(g.gap)}).concat([0.2]));
        return <div className="p-4" style={cardSt}>
          <SectionHead T={N} title="Where the two part company" count={yAnalysis.genres.length} aside={<span className="text-xs" style={{color:N.muted}}>overall {(yAnalysis.bias>0?'+':'')+yAnalysis.bias.toFixed(2)}</span>}/>
          <div className="text-xs mb-3" style={{color:N.muted}}>Average gap by genre, Yesmine minus Babylonian, for genres with five or more shared films. Right of the line Yesmine is the more generous of the two. Click a row for its films.</div>
          <div className="space-y-1">
            {yAnalysis.genres.map(function(g){
              var pos=g.gap>=0,c=pos?VIZ_SERIES[2]:VIZ_MARK,w=Math.abs(g.gap)/gmax*50;
              return <div key={g.name} className="flex items-center gap-2 cursor-pointer" title={g.n+' shared films'}
                onClick={function(){openDrill(g.name+' \u00b7 '+(g.gap>=0?'+':'')+g.gap.toFixed(2)+' Yesmine',g.films)}}>
                <Glide className="w-24 md:w-32 text-xs text-right" title={g.name} style={{color:N.inkSoft,flex:'none'}}>{g.name}</Glide>
                <div className="w-8 text-xs text-right" style={{color:N.mutedSoft}}>{g.n}</div>
                <div className="flex-1 relative" style={{height:22,background:N.surfaceAlt,borderRadius:4}}>
                  <div style={{position:'absolute',left:'50%',top:0,bottom:0,width:1,background:N.borderStrong}}/>
                  <div style={{position:'absolute',top:5,height:12,borderRadius:2,background:c,left:(pos?50:50-w)+'%',width:Math.max(w,0.4)+'%'}}/>
                </div>
                <div className="w-12 text-xs text-right font-mono" style={{color:c,fontWeight:500}}>{(pos?'+':'')+g.gap.toFixed(2)}</div>
              </div>})}
          </div>
        </div>;
      })()}
      <div className="p-4" style={cardSt}>
        <SectionHead T={N} title="Ratings side by side" aside={<div className="flex gap-1 flex-wrap"><button onClick={function(){sYSort(ySort==="dateNew"?"dateOld":"dateNew")}} style={(ySort==="dateNew"||ySort==="dateOld")?{padding:'3px 8px',fontSize:10,fontWeight:500,color:T.chartTextColor||NEUTRAL.ink,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}:btnSecondary}>{ySort==="dateOld"?"Newest first":"Oldest first"}</button><button onClick={function(){sYSort(ySort==="agree"?"disagree":"agree")}} style={(ySort==="agree"||ySort==="disagree")?{padding:'3px 8px',fontSize:10,fontWeight:500,color:T.chartTextColor||NEUTRAL.ink,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}:btnSecondary}>{ySort==="agree"?"Most divided":"Most aligned"}</button><button onClick={function(){sYSort(ySort==="myHigh"?"myLow":"myHigh")}} style={(ySort==="myHigh"||ySort==="myLow")?{padding:'3px 8px',fontSize:10,fontWeight:500,color:T.chartTextColor||NEUTRAL.ink,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}:btnSecondary}>{ySort==="myHigh"?"Lowest rated":"Highest rated"}</button></div>}/>
        <div className="max-h-96 overflow-y-auto"><table className="w-full text-xs"><thead><tr style={{color:N.muted,borderBottom:'0.5px solid '+N.border}}><th className="text-left py-1.5" style={{fontWeight:400,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase'}}>Film</th><th className="text-right py-1.5" style={{fontWeight:400,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase'}}>Babylonian</th><th className="text-right py-1.5" style={{fontWeight:400,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase'}}>Yesmine</th><th className="text-right py-1.5" style={{fontWeight:400,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase'}}>Diff</th></tr></thead><tbody>{yFilms.slice().sort(function(a,b){if(ySort==="dateNew"||ySort==="date")return a.date>b.date?-1:1;if(ySort==="dateOld")return a.date<b.date?-1:1;if(ySort==="agree")return(a.diff===null?99:a.diff)-(b.diff===null?99:b.diff);if(ySort==="disagree")return(b.diff===null?-1:b.diff)-(a.diff===null?-1:a.diff);if(ySort==="myHigh")return(b.rating||0)-(a.rating||0);if(ySort==="myLow")return(a.rating||99)-(b.rating||99);return 0}).map(function(f,i){return <tr key={i} style={{borderBottom:'0.5px solid '+N.border}}><td className="py-1.5" style={{color:N.inkSoft}}>{f.name} <span style={{color:N.muted}}>({f.year})</span></td><td className="py-1.5 text-right" style={{color:f.rating!==null?N.ink:N.mutedSoft}}>{f.rating!==null?f.rating+'★':'—'}</td><td className="py-1.5 text-right" style={{color:typeof f.yRating==="number"?N.ink:N.mutedSoft}}>{typeof f.yRating==="number"?f.yRating+'★':(f.yRating||'—')}</td><td className="py-1.5 text-right" style={{color:f.diff!==null?N.ink:N.mutedSoft,fontWeight:f.diff!==null&&(f.diff<=0.5||f.diff>=2)?500:400}}>{f.diff!==null?f.diff.toFixed(1):'—'}</td></tr>})}</tbody></table></div>
      </div>
    </div>}

    {/* ===== TASTE ===== */}
    {tab==='taste'&&<div className="space-y-6">
      {/* Two subjects share this tab: what you like, and where your own record disagrees with
          itself. They used to run as one long scroll with a rule between them; a switch keeps
          each half short enough to take in. Every panel is the same card (Panel) and colour
          means one thing: slate for a plain count or score, green and orange for direction. */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="inline-flex" style={{border:'0.5px solid '+N.border,borderRadius:6,padding:2,background:N.surface}}>
          {[{k:'taste',l:'Your taste'},{k:'second',l:'Second thoughts'}].map(function(o){var on=ratSec===o.k;
            return <button key={o.k} onClick={function(){sRatSec(o.k)}} style={{padding:'6px 14px',fontSize:12,borderRadius:4,cursor:'pointer',border:'none',
              fontWeight:on?500:400,background:on?N.surfaceAlt:'transparent',color:on?N.ink:N.muted}}>{o.l}</button>})}
        </div>
      </div>

      {ratSec==='taste'&&<div className="space-y-6">
      {/* DISTRIBUTION. With the "+ rated, never logged" chip on, the films rated without a
          diary row stack on top of the logged ones in a lighter slate -- this is where "The
          shelf before the diary" used to be its own panel. */}
      <Panel title="How the ratings fall"
        aside={<span className="text-xs" style={{color:N.muted}}>{statsOnce.rated} {useRated?'rated':'logged'} films {'·'} average <span style={{color:N.ink,fontWeight:500}}>{statsOnce.avg.toFixed(2)}{'★'}</span>{useRated&&ratFind.onlyAvg!=null&&<span> {'·'} never logged {ratFind.onlyAvg.toFixed(2)}{'★'}</span>}</span>}
        caption={useRated?'Bright: logged in the diary. Dim: rated, never logged, mostly watched before the diary began. Click a bar for its films.':'Click a bar for its films.'}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={rDist}>
            <CartesianGrid strokeDasharray="3 3" stroke={N.border} vertical={false}/>
            <XAxis dataKey="rating" tick={{fill:N.muted,fontSize:11}} tickFormatter={function(v){return v+'★'}}/>
            <YAxis tick={{fill:N.muted,fontSize:10}} width={36}/>
            <Tooltip cursor={{fill:N.surfaceAlt}} content={function(p){if(!p.active||!p.payload||!p.payload.length)return null;var d=p.payload[0].payload;
              return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11}}>
                <div style={{color:N.ink,fontWeight:500}}>{d.rating}{'★'} {'·'} {d.count} films</div>
                {useRated&&<div style={{color:N.muted,marginTop:2}}>{d.logged} logged {'·'} {d.only} never logged</div>}</div>}}/>
            <Bar dataKey="logged" stackId="r" name="Logged" radius={useRated?[0,0,0,0]:[3,3,0,0]} cursor="pointer" onClick={function(d){sSR(function(p){return p===parseFloat(d.rating)?null:parseFloat(d.rating)})}}>
              {rDist.map(function(d,i){var r=parseFloat(d.rating),a=sR===r;return <Cell key={i} fill={VIZ_DATA} fillOpacity={sR!==null&&!a?0.25:1}/>})}
            </Bar>
            {useRated&&<Bar dataKey="only" stackId="r" name="Never logged" radius={[3,3,0,0]} cursor="pointer" onClick={function(d){sSR(function(p){return p===parseFloat(d.rating)?null:parseFloat(d.rating)})}}>
              {rDist.map(function(d,i){var r=parseFloat(d.rating),a=sR===r;return <Cell key={i} fill={blend(VIZ_DATA,N.surface,0.55)} fillOpacity={sR!==null&&!a?0.25:1}/>})}
            </Bar>}
          </BarChart>
        </ResponsiveContainer>
        {sR!==null&&<FilmList T={N} title={sR+'★'} films={selFilms} onClose={function(){sSR(null)}}/>}
      </Panel>

      {/* DECADES AS A RIBBON -- every decade from the earliest to the latest gets a slot, width
          carries the count, the dashed gaps are the finding. Fill now carries the decade's
          average against yours: green above, orange below, deeper the further off. */}
      <Panel title="A century of film, decade by decade"
        aside={<span className="text-xs" style={{color:N.muted}}><span className="inline-flex items-center gap-1.5">{'below'}
          {[-0.5,-0.3,-0.1,0,0.1,0.3,0.5].map(function(v){return <span key={v} title={(v>0?'+':v<0?'\u2212':'')+Math.abs(v).toFixed(1)+'\u2605 vs your average'} style={{display:'inline-block',width:14,height:10,borderRadius:2,background:decFill(v)}}/>})}
          {'above your '+statsOnce.avg.toFixed(2)+'\u2605 average'}</span></span>}
        caption="Width is how many films. The stronger the colour, the further the decade's average sits from yours. Click a decade for its films.">
        <div className="flex gap-1 items-stretch" style={{height:54}}>
          {decRibbon.map(function(d){var on=sDe===d.label,empty=d.Films===0;
            // Fill runs from the neutral segment grey (on your average) to full green or orange
            // (half a star off or more). Starting from grey rather than from the panel's dark
            // background is what keeps a slight lean reading as "a little orange" instead of brown.
            var diff=d.Avg?d.Avg-statsOnce.avg:0;
            var bg=empty?'transparent':decFill(diff),fg=textOn(bg);
            return <div key={d.dec} onClick={function(){if(!empty){sSDe(on?null:d.label);sSTg(null)}}}
              title={empty?d.label+' — nothing watched':d.label+' — '+d.Films+' films, '+d.pct.toFixed(1)+'% of the collection'+(d.Avg?', '+d.Avg.toFixed(2)+'★ ('+(diff>=0?'+':'')+diff.toFixed(2)+')':'')}
              style={{flexGrow:d.Films,flexBasis:0,minWidth:empty?20:36,cursor:empty?'default':'pointer',
                background:bg,opacity:empty?1:(sDe&&!on?0.3:1),
                border:empty?'0.5px dashed '+N.borderStrong:'none',borderRadius:4,
                outline:on?'1.5px solid '+N.ink:'none',
                display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',overflow:'hidden'}}>
              {!empty&&<span style={{fontSize:12,fontWeight:600,lineHeight:1,color:fg}}>{d.Films}</span>}
              {!empty&&d.Avg>0&&<span style={{fontSize:9,marginTop:2,opacity:0.85,color:fg}}>{d.Avg.toFixed(1)}{'★'}</span>}
            </div>})}
        </div>
        <div className="flex gap-1 mt-1">{decRibbon.map(function(d){var empty=d.Films===0;return <div key={d.dec} className="text-center" style={{flexGrow:d.Films,flexBasis:0,minWidth:empty?20:36,fontSize:9,color:empty?N.mutedSoft:N.muted,whiteSpace:'nowrap',overflow:'hidden'}}>
          <div>{empty?'’'+String(d.dec).slice(2):d.label}</div>
          {!empty&&<div style={{color:N.inkSoft,fontWeight:500,marginTop:1}}>{d.pct<1?'<1%':Math.round(d.pct)+'%'}</div>}
        </div>})}</div>
        <FilmList T={N} title={sDe} films={decF} onClose={function(){sSDe(null)}}/>
      </Panel>

      {/* THE TASTE MAP -- volume on one axis, verdict on the other, the median crosshair
          turning the four corners into four statements. */}
      <Panel title="The taste map"
        count={quadHit?quadHit.hit.length+' of '+quad.pts.length:quad.pts.length}
        aside={<div className="flex gap-1 flex-wrap items-center">
          <input value={quadQ} onChange={function(e){sQuadQ(e.target.value)}} placeholder="find…" spellCheck={false}
            style={{background:N.surface,border:'0.5px solid '+(quadQ?T.primary:N.border),borderRadius:4,color:N.ink,padding:'3px 8px',fontSize:11,width:96,outline:'none'}}/>
          {quadQ&&<button onClick={function(){sQuadQ('')}} title="clear" style={{background:'transparent',border:'none',color:N.muted,fontSize:11,cursor:'pointer',padding:'0 2px'}}>{'✕'}</button>}
          {QUAD_SETS.map(function(q){var a=quadSet===q.id;return <button key={q.id} onClick={function(){sQuadSet(q.id);cls()}} style={a?{padding:'3px 8px',fontSize:10,fontWeight:500,color:T.chartTextColor||NEUTRAL.ink,background:T.primary,border:'0.5px solid '+T.primary,borderRadius:4}:btnSecondary}>{q.l}</button>})}</div>}
        caption={(quadCfg.diaryOnly||!useRated?'Logged films':'Rated films')+(quadCfg.floor?', for '+quadCfg.floor:'')+'. Dashed lines mark the median on both axes. Click a dot for its films.'}>
        {quad.pts.length<3?<div className="text-xs py-8 text-center" style={{color:N.mutedSoft}}>Not enough rated films in this set yet.</div>:<div>
          {/* Quadrant captions sit outside the plot so they never collide with a dot label. */}
          <div className="flex justify-between" style={{paddingLeft:48,paddingRight:26,fontSize:9,letterSpacing:'0.12em',textTransform:'uppercase',color:N.mutedSoft}}><span>{qw.corners[0]}</span><span>{qw.corners[1]}</span></div>
          <ResponsiveContainer width="100%" height={330}>
            <ScatterChart margin={{top:18,right:24,bottom:24,left:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke={N.border}/>
              <XAxis type="number" dataKey="Films" tick={{fill:N.muted,fontSize:10}} label={{value:'films seen',position:'insideBottom',offset:-14,fill:N.mutedSoft,fontSize:10}}/>
              <YAxis type="number" dataKey="Avg" domain={quad.yDom} width={46} tick={{fill:N.muted,fontSize:10}} tickFormatter={function(v){return v.toFixed(1)}} label={{value:'average rating',angle:-90,position:'insideLeft',offset:16,fill:N.mutedSoft,fontSize:10}}/>
              <ZAxis range={[70,70]}/>
              <Tooltip content={function(p){if(!p.active||!p.payload||!p.payload.length)return null;var d=p.payload[0].payload;var hv=d.Films>=quad.mx,hr=d.Avg>=quad.my;var verdict=hv&&hr?qw.hh:hv?qw.hl:hr?qw.lh:qw.ll;return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11}}><div style={{color:N.ink,fontWeight:500}}>{d.name}</div><div style={{color:N.inkSoft,marginTop:2}}>{d.Films} films {'·'} {d.Avg.toFixed(2)}{'★'}</div><div style={{color:N.muted,marginTop:2}}>{verdict}</div></div>}}/>
              <ReferenceLine x={quad.mx} stroke={N.borderStrong} strokeDasharray="4 4"/>
              <ReferenceLine y={quad.my} stroke={N.borderStrong} strokeDasharray="4 4"/>
              {/* One opacity for every dot, so brightness can only mean overlap. The search dims
                  what it did not match, the single deliberate exception. */}
            {quadHit
                ? [<Scatter key="miss" data={quadHit.miss} fill={VIZ_DATA} fillOpacity={0.12}/>,
                   <Scatter key="hit" data={quadHit.hit} fill={VIZ_DATA} fillOpacity={0.75} cursor="pointer" onClick={function(d){quadPick(d&&d.payload?d.payload.name:d&&d.name)}}>
                     <LabelList dataKey="name" position="top" offset={9} style={{fill:NEUTRAL.ink,fontSize:10}}/>
                   </Scatter>]
                : [<Scatter key="plain" data={quad.plain} fill={VIZ_DATA} fillOpacity={0.75} cursor="pointer" onClick={function(d){quadPick(d&&d.payload?d.payload.name:d&&d.name)}}/>,
                   <Scatter key="top" data={quad.labeled} fill={VIZ_DATA} fillOpacity={0.75} cursor="pointer" onClick={function(d){quadPick(d&&d.payload?d.payload.name:d&&d.name)}}>
                     <LabelList dataKey="name" position="top" offset={9} style={{fill:NEUTRAL.inkSoft,fontSize:10}}/>
                   </Scatter>]}
            </ScatterChart>
          </ResponsiveContainer>
          <div className="flex justify-between" style={{paddingLeft:48,paddingRight:26,fontSize:9,letterSpacing:'0.12em',textTransform:'uppercase',color:N.mutedSoft}}><span>{qw.corners[2]}</span><span>{qw.corners[3]}</span></div>
        </div>}
        {quadCfg.ownList&&<FilmList T={N} title={quadSelName?quadSelName+(quadSet==='friend'?' — watched together':''):null} films={quadFilms} onClose={function(){cls()}}/>}
      </Panel>

      {/* TAGS -- the one set that is not a partition of the collection, so it keeps a table. */}
      <Panel title="What a tag is worth" count={tagLift.rows.length}
        aside={<span className="text-xs" style={{color:N.muted}}>logged baseline <span style={{color:N.ink,fontWeight:500}}>{tagLift.base.toFixed(2)}{'★'}</span></span>}
        caption={'Each tag’s average against your overall one. '+tagLift.untagged+' of '+efOnce.length+' films carry no tag, so this describes a minority. Click a tag for its films.'}>
        <div className="space-y-1">
          {tagLift.rows.map(function(r){
            var pos=r.lift>=0,c=pos?VIZ_GOOD:VIZ_MARK,w=Math.abs(r.lift)/tagLift.max*50,thin=r.Films<15,on=sTg===r.name;
            return <div key={r.tag} onClick={function(){sSTg(on?null:r.name);sSDe(null)}} className="flex items-center gap-2 cursor-pointer py-0.5 px-1"
              title={thin?r.Films+' films only — treat this one lightly':r.Films+' films'}
              style={{borderRadius:4,background:on?N.surfaceAlt:'transparent',boxShadow:on?'inset 0 0 0 1px '+T.primary:'none'}}>
              <Glide className="w-24 md:w-32 text-xs text-right" title={r.name} style={{color:N.inkSoft,flex:'none'}}>{r.name}</Glide>
              <div className="w-8 text-xs text-right" style={{color:N.mutedSoft}}>{r.Films}</div>
              <div className="flex-1 relative" style={{height:20,background:N.surfaceAlt,borderRadius:4}}>
                <div style={{position:'absolute',left:'50%',top:0,bottom:0,width:1,background:N.borderStrong}}/>
                <div style={{position:'absolute',top:4,height:12,borderRadius:2,background:c,opacity:thin?0.5:1,
                  left:(pos?50:50-w)+'%',width:Math.max(w,0.4)+'%'}}/>
              </div>
              <div className="w-12 text-xs text-right font-mono" style={{color:N.ink}}>{r.Avg.toFixed(2)}{'★'}</div>
              <div className="w-12 text-xs text-right font-mono" style={{color:c,fontWeight:500}}>{(pos?'+':'')+r.lift.toFixed(2)}</div>
            </div>})}
        </div>
        <div className="flex mt-1"><div className="w-24 md:w-32"/><div className="w-8"/><div className="flex-1 flex justify-between" style={{fontSize:9,color:N.mutedSoft}}><span>{'−'}{tagLift.max.toFixed(2)}</span><span>{tagLift.base.toFixed(2)}{'★'}</span><span>+{tagLift.max.toFixed(2)}</span></div><div className="w-12"/><div className="w-12"/></div>
        <FilmList T={N} title={sTg} films={tagF} onClose={function(){sSTg(null)}}/>
      </Panel>
      </div>}

      {/* ===== SECOND THOUGHTS ===== Ignores the year filter: a change of mind belongs to the
          whole history. */}
      {ratSec==='second'&&(!allRatings.length?<div className="p-4 text-xs" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4,color:N.muted}}>No ratings export loaded. Import your Letterboxd folder again {'—'} <span style={{color:N.inkSoft}}>ratings.csv</span> is what holds your current score for each film, and everything in this section is the gap between it and the diary.</div>:<div className="space-y-6">

        <div className="grid grid-cols-2 md:grid-cols-4" style={{border:'0.5px solid '+N.border,borderRadius:4}}>
          <Stat T={N} label="Films re-scored" value={revisions.rows.length} sub={revisions.up.length+' up, '+revisions.down.length+' down'}/>
          <Stat T={N} label="Net drift" value={(revisions.net>0?'+':'')+revisions.net.toFixed(2)} sub="average change" color={revisions.net>0?VIZ_GOOD:revisions.net<0?VIZ_MARK:N.ink}/>
          <Stat T={N} label="Biggest riser" value={revisions.riser?'+'+revisions.riser.delta.toFixed(1)+'★':'—'} sub={revisions.riser?revisions.riser.name+' ('+revisions.riser.from+'→'+revisions.riser.to+')':''} color={VIZ_GOOD}/>
          <Stat T={N} label="Biggest faller" value={revisions.faller?revisions.faller.delta.toFixed(1)+'★':'—'} sub={revisions.faller?revisions.faller.name+' ('+revisions.faller.from+'→'+revisions.faller.to+')':''} color={VIZ_MARK} noBorder/>
        </div>

        {/* SLOPE CHART -- direction and distance in one mark, sorted by how far the mind moved. */}
        {revisions.rows.length>0&&<Panel title="Changes of heart" count={heartRows.length}
          aside={<div className="flex gap-1">
            {[{k:'all',l:'Both',c:N.inkSoft},{k:'up',l:'Climbed',c:VIZ_GOOD},{k:'down',l:'Fell',c:VIZ_MARK}].map(function(o){var on=heartDir===o.k;
              return <button key={o.k} onClick={function(){sHeartDir(o.k);sRevOpen(false)}}
                style={{padding:'3px 8px',fontSize:10,borderRadius:4,cursor:'pointer',fontWeight:on?500:400,
                  background:on?N.surfaceAlt:'transparent',border:'0.5px solid '+(on?o.c:N.border),color:on?o.c:N.muted}}>
                {o.l} <span style={{color:N.mutedSoft,fontWeight:400}}>{o.k==='all'?revisions.rows.length:o.k==='up'?revisions.up.length:revisions.down.length}</span>
              </button>})}
          </div>}
          caption="From the first rating logged (hollow dot) to the rating held now.">
          <div className="space-y-1">
            {heartRows.slice(0,revOpen?heartRows.length:8).map(function(r,i){
              var up=r.delta>0,c=up?VIZ_GOOD:VIZ_MARK,pc=function(v){return((v-0.5)/4.5)*100};
              var a=Math.min(pc(r.from),pc(r.to)),b=Math.max(pc(r.from),pc(r.to));
              return <div key={i} className="flex items-center gap-2">
                <Glide className="w-24 md:w-44 text-xs text-right" title={r.name+' ('+r.year+') — '+r.how} style={{color:N.inkSoft,flex:'none'}}>{r.name}</Glide>
                <div className="flex-1 relative" style={{height:22,background:N.surfaceAlt,borderRadius:4}}>
                  <div style={{position:'absolute',top:10,left:a+'%',width:(b-a)+'%',height:2,background:c}}/>
                  <div title={'was '+r.from+'★'} style={{position:'absolute',top:6,left:'calc('+pc(r.from)+'% - 5px)',width:10,height:10,borderRadius:'50%',background:N.surfaceAlt,border:'1.5px solid '+N.borderStrong}}/>
                  <div title={'now '+r.to+'★'} style={{position:'absolute',top:6,left:'calc('+pc(r.to)+'% - 5px)',width:10,height:10,borderRadius:'50%',background:c}}/>
                </div>
                <div className="w-12 text-xs text-right font-mono" style={{color:c,fontWeight:500}}>{(up?'+':'')+r.delta.toFixed(1)}</div>
                <div className="w-16 text-xs text-right" style={{color:N.mutedSoft}}>{r.how}</div>
              </div>})}
          </div>
          {/* Ticks at their true position on the 0.5-5 track. */}
          <div className="flex mt-1"><div className="w-24 md:w-44"/><div className="flex-1 relative" style={{height:12}}>{[0.5,1,2,3,4,5].map(function(v){var l=((v-0.5)/4.5)*100;return <span key={v} style={{position:'absolute',left:l+'%',transform:'translateX('+(v===0.5?'0':v===5?'-100%':'-50%')+')',fontSize:9,color:N.mutedSoft,whiteSpace:'nowrap'}}>{v}{'★'}</span>})}</div><div className="w-12"/><div className="w-16"/></div>
          {heartRows.length>8&&<button onClick={function(){sRevOpen(function(v){return!v})}} className="w-full text-xs py-1.5 mt-3" style={{color:N.muted,background:'transparent',border:'0.5px solid '+N.border,borderRadius:4,cursor:'pointer'}}>{revOpen?'Show fewer':'Show all '+heartRows.length}</button>}
        </Panel>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {revisions.pairs.length>2&&<Panel title="Does a second viewing help?" count={revisions.drift.length}
          aside={<span className="text-xs" style={{color:N.muted}}><span style={{color:VIZ_GOOD}}>{ratFind.rU} up</span> {'·'} {ratFind.rS} same {'·'} <span style={{color:VIZ_MARK}}>{ratFind.rD} down</span></span>}
          caption="First rating across, latest up. Above the diagonal it rose. Bigger dots hold more films.">
          <ResponsiveContainer width="100%" height={240}>
            <ScatterChart margin={{top:10,right:16,bottom:20,left:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke={N.border}/>
              <XAxis type="number" dataKey="x" domain={[0,5.5]} ticks={[1,2,3,4,5]} tick={{fill:N.muted,fontSize:10}} label={{value:'first rating',position:'insideBottom',offset:-12,fill:N.mutedSoft,fontSize:10}}/>
              <YAxis type="number" dataKey="y" domain={[0,5.5]} ticks={[1,2,3,4,5]} width={38} tick={{fill:N.muted,fontSize:10}} label={{value:'latest',angle:-90,position:'insideLeft',offset:14,fill:N.mutedSoft,fontSize:10}}/>
              <ZAxis dataKey="n" range={[45,360]}/>
              <Tooltip content={function(p){if(!p.active||!p.payload||!p.payload.length)return null;var d=p.payload[0].payload;return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11,maxWidth:240}}><div style={{color:N.ink,fontWeight:500}}>{d.x}{'★'} {'→'} {d.y}{'★'}</div><div style={{color:N.muted,marginTop:2}}>{d.n} {d.n===1?'film':'films'}</div><div style={{color:N.inkSoft,marginTop:4}}>{d.names.slice(0,4).join(', ')}{d.names.length>4?' +'+(d.names.length-4)+' more':''}</div></div>}}/>
              <ReferenceLine segment={[{x:0.5,y:0.5},{x:5,y:5}]} stroke={N.borderStrong} strokeDasharray="4 4"/>
              <Scatter data={revisions.pairs} fill={VIZ_DATA} fillOpacity={0.75} cursor="pointer"
                onClick={function(d){var c=(d&&d.payload)||d;if(c&&c.films)openDrill(c.x+'★ then '+c.y+'★',c.films)}}/>
            </ScatterChart>
          </ResponsiveContainer>
        </Panel>}

        {inflation.data.length>10&&<Panel title="Growing more generous?"
          aside={<span className="text-xs" style={{color:N.muted}}>mean {inflation.mean.toFixed(2)}{'★'}</span>}
          caption={'Rolling average of the last '+inflation.w+' ratings, in the order logged. Click a point for the '+inflation.w+' behind it.'}>
          <div style={{cursor:'pointer'}}>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={inflation.data} onClick={function(st){
              // A Line reports the series rather than a point, so read the hovered index from the
              // chart state, or the active dot's own payload; openDrill ignores an empty list.
              var d=(st&&st.activePayload&&st.activePayload[0]&&st.activePayload[0].payload)
                ||(st&&st.activeTooltipIndex!=null?inflation.data[st.activeTooltipIndex]:null);
              if(d)openDrillWindow(d);
            }}
            style={{cursor:'pointer'}}>
              <CartesianGrid strokeDasharray="3 3" stroke={N.border}/>
              {/* Numeric, keyed on the point's own index: a category axis with hundreds of
                  duplicate month labels cannot address one point. */}
              <XAxis type="number" dataKey="x" domain={['dataMin','dataMax']} tick={{fill:N.muted,fontSize:9}} angle={-45} textAnchor="end" height={46}
                tickFormatter={function(v){var pt=inflation.data[Math.round(v)];return pt?pt.d:''}}/>
              <YAxis domain={[function(v){return Math.floor(v*10)/10-0.05},function(v){return Math.ceil(v*10)/10+0.05}]} width={40} tick={{fill:N.muted,fontSize:10}} tickFormatter={function(v){return v.toFixed(1)}}/>
              <Tooltip content={function(pp){if(!pp.active||!pp.payload||!pp.payload.length)return null;var d=pp.payload[0].payload;
                return <div style={{background:N.paper,border:'0.5px solid '+N.borderStrong,borderRadius:4,padding:'8px 12px',fontSize:11,maxWidth:260}}>
                  <div style={{color:N.ink,fontWeight:500}}>{d.avg.toFixed(2)}{'★'} rolling average</div>
                  <div style={{color:N.muted,marginTop:2}}>after {d.name} ({d.year}) {'·'} {d.date}</div>
                  <div style={{color:N.mutedSoft,marginTop:2}}>that film scored {d.rating}{'★'} {'·'} click for the {inflation.w} behind this point</div>
                </div>}}/>
              <ReferenceLine y={inflation.mean} stroke={N.borderStrong} strokeDasharray="4 4"/>
              <Line type="monotone" dataKey="avg" name="Rolling average" stroke={VIZ_DATA} strokeWidth={2}
                dot={false}
                activeDot={{r:4,fill:VIZ_DATA,cursor:'pointer',onClick:function(a,b){var d=(a&&a.payload)||(b&&b.payload);if(d)openDrillWindow(d)}}}/>
            </LineChart>
          </ResponsiveContainer>
          </div>
        </Panel>}
        </div>
      </div>)}
    </div>}

    {/* ===== RANKINGS ===== */}
    {tab==='rankings'&&<div className="space-y-8">
      {top50Evo.years.length>0&&(function(){
        // Chronological for the arithmetic, reversed for the display: the current rank is what a
        // reader looks for first, so it sits in the first column. Movement still compares a year
        // against the one BEFORE it in time, not against the column to its left, which after the
        // reversal is the year after.
        var yrs2=top50Evo.years;
        var cols=yrs2.slice().reverse();
        var prevYearOf=function(y){var ci=yrs2.indexOf(y);return ci>0?yrs2[ci-1]:null};
        var moveOf=function(fi){var py=prevYearOf(top50Evo.last);var r=fi.ranks[top50Evo.last],prev=py!==null?fi.ranks[py]:null;
          return{r:r,prev:prev,move:r&&prev?(prev-r):null,isNew:!!(r&&!prev&&py!==null)}};
        var rows=function(list){return list.map(function(fi,i){
          var inLatest=fi.ranks[top50Evo.last]!==undefined;
          return <tr key={i} style={{borderBottom:'0.5px solid '+N.border}}>
            <td className="py-1.5" style={{color:N.inkSoft}}><span className="flex items-center gap-2"><Poster meta={gMeta(fi)} w={22}/>{fi.name} <span style={{color:N.muted}}>({fi.year})</span></span></td>
            {cols.map(function(y){
              var ci=yrs2.indexOf(y),py=ci>0?yrs2[ci-1]:null;
              var r=fi.ranks[y],prev=py!==null?fi.ranks[py]:null;
              var move=r&&prev?(prev-r):null,isNew=r&&!prev&&py!==null,isOut=!r&&prev;
              return <td key={y} className="py-1.5 text-center"><div className="flex items-center justify-center gap-0.5">
                {r?<span style={{fontWeight:500,color:N.ink}}>{r}</span>:isOut?<span className="text-xs" style={{color:MOVE_DOWN}}>OUT</span>:<span style={{color:N.mutedSoft}}>{'—'}</span>}
                {r&&py!==null&&(isNew?<span className="ml-0.5" style={{fontSize:10,color:MOVE_NEW,fontWeight:500}}>NEW</span>
                  :move!==null?<span className="ml-0.5" style={{fontSize:10,color:move>0?MOVE_UP:move<0?MOVE_DOWN:N.mutedSoft}}>{move>0?'▲'+move:move<0?'▼'+Math.abs(move):'='}</span>:null)}
              </div></td>})}
            {!inLatest&&<td className="py-1.5 text-right whitespace-nowrap" style={{color:N.mutedSoft,fontSize:10}}>left at {'#'+fi.lastRank}</td>}
          </tr>})};
        var head=function(extra){return <thead><tr style={{color:N.muted,borderBottom:'0.5px solid '+N.border}}>
          <th className="text-left py-2" style={{fontWeight:400,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase'}}>Film</th>
          {cols.map(function(y){return <th key={y} className="text-center py-2" style={{width:80,fontWeight:400,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase'}}>{y}</th>})}
          {extra&&<th className="text-right py-2" style={{fontWeight:400,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase'}}>Last rank</th>}
        </tr></thead>};

        // What changed this year, as four counts. Fifty rows of arrows is a lot to add up by eye.
        var moves=top50Evo.current.map(moveOf);
        // No "dropped out": the list is a fixed fifty, so departures always equal new entries
        // and printing both said the same number twice.
        var summary=[
          {l:'climbed',n:moves.filter(function(m){return m.move>0}).length,c:MOVE_UP},
          {l:'slipped',n:moves.filter(function(m){return m.move<0}).length,c:MOVE_DOWN},
          {l:'new entries',n:moves.filter(function(m){return m.isNew}).length,c:MOVE_NEW},
          {l:'unmoved',n:moves.filter(function(m){return m.move===0}).length,c:N.mutedSoft}
        ];

        // The four films the year actually turned on. The summary counts how much moved; these
        // name what moved furthest, which is the part worth reading.
        var py=prevYearOf(top50Evo.last);
        var moved=top50Evo.current.map(function(fi){return{fi:fi,m:moveOf(fi)}}).filter(function(x){return x.m.move!==null});
        var climber=moved.filter(function(x){return x.m.move>0}).sort(function(a,b){return b.m.move-a.m.move})[0];
        var faller=moved.filter(function(x){return x.m.move<0}).sort(function(a,b){return a.m.move-b.m.move})[0];
        var entrant=top50Evo.current.filter(function(fi){return moveOf(fi).isNew})
          .sort(function(a,b){return a.ranks[top50Evo.last]-b.ranks[top50Evo.last]})[0];
        // Highest departure is measured from the rank it held last year, not the rank it once
        // reached: what matters is how far up the list it was when it fell off.
        var departed=py===null?null:top50Evo.gone.filter(function(f){return f.ranks[py]!==undefined})
          .sort(function(a,b){return a.ranks[py]-b.ranks[py]})[0];
        var titleOf=function(f){return f.name+' ('+f.year+')'};
        var highlights=[
          climber&&{l:'Biggest climber',v:'\u25B2'+climber.m.move,c:MOVE_UP,sub:titleOf(climber.fi),note:climber.m.prev+' \u2192 '+climber.m.r},
          entrant&&{l:'Highest new entry',v:'#'+entrant.ranks[top50Evo.last],c:MOVE_NEW,sub:titleOf(entrant),note:'straight in'},
          faller&&{l:'Biggest fall',v:'\u25BC'+Math.abs(faller.m.move),c:MOVE_DOWN,sub:titleOf(faller.fi),note:faller.m.prev+' \u2192 '+faller.m.r},
          departed&&{l:'Highest departure',v:'#'+departed.ranks[py],c:NEUTRAL.mutedSoft,sub:titleOf(departed),note:'off the list'}
        ].filter(Boolean);

        return <div className="space-y-8">
          <div>
            <SectionHead T={N} title={'The current list'} count={top50Evo.current.length} aside={<div className="flex gap-1"><button onClick={function(){sTopAsList(function(v){return!v})}} style={btnSecondary}>{topAsList?'As posters':'As table'}</button></div>}/>
            {/* The year-on-year churn in one line, so the wall below can be read for pleasure
                rather than arithmetic. */}
            <div className="flex flex-wrap gap-x-5 gap-y-1 mb-4 text-xs" style={{color:N.muted}}>
              <span>In {top50Evo.last}:</span>
              {summary.map(function(x){return <span key={x.l}><span style={{color:x.c,fontWeight:500}}>{x.n}</span> {x.l}</span>})}
            </div>
            {highlights.length>0&&<div className="grid grid-cols-2 md:grid-cols-4 mb-5" style={{borderTop:'0.5px solid '+N.border,borderBottom:'0.5px solid '+N.border}}>
              {highlights.map(function(h,hi){return <div key={h.l} className="px-4 py-3" style={{borderRight:hi===highlights.length-1?'none':'0.5px solid '+N.border}}>
                <div className="mb-1.5" style={{fontSize:9,letterSpacing:'0.15em',color:N.muted,textTransform:'uppercase'}}>{h.l}</div>
                <div style={{fontSize:20,fontWeight:500,lineHeight:1,color:h.c,fontVariantNumeric:'tabular-nums'}}>{h.v}</div>
                <div className="mt-1.5" style={{fontSize:11,color:N.inkSoft,lineHeight:1.35}}>{h.sub}</div>
                <div style={{fontSize:10,color:N.mutedSoft,marginTop:2}}>{h.note}</div>
              </div>})}
            </div>}
            {/* Ten across, because 50 divides by it: five full rows rather than four and an
                orphan. The crowding was mostly the gutter, so that doubles while the poster
                itself only comes down a little. */}
            {topAsList
              ? <div className="overflow-x-auto"><div style={{minWidth:380}}><table className="w-full text-xs">{head(false)}<tbody>{rows(top50Evo.current)}</tbody></table></div></div>
              : <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-10 gap-x-6 gap-y-7">
                  {top50Evo.current.map(function(fi){
                    var m=moveOf(fi);
                    // The guard has to be a boolean. `m.isNew||m.move` yields the NUMBER 0 for a
                    // film that held its rank, and React renders a literal 0.
                    var moved=m.isNew||m.move!==null;
                    var mc=m.isNew?MOVE_NEW:m.move>0?MOVE_UP:m.move<0?MOVE_DOWN:NEUTRAL.mutedSoft;
                    return <div key={fi.name+fi.year} title={fi.name+' ('+fi.year+')'+(m.prev?' — was #'+m.prev+' in '+prevYearOf(top50Evo.last):'')}>
                      {/* The poster fills the cell, so anything pinned to an edge sits on the
                          image rather than in the gutter between two of them. */}
                      <div style={{position:'relative',lineHeight:0}}>
                        <Poster meta={gMeta(fi)} fill/>
                        {/* Movement as a filled pill on the artwork, ringed in the page colour so
                            it reads against a busy poster. */}
                        {moved&&<div style={{position:'absolute',top:5,right:5,minWidth:18,height:18,borderRadius:999,
                          background:mc,color:textOn(mc),fontSize:9,fontWeight:700,padding:'0 5px',
                          display:'flex',alignItems:'center',justifyContent:'center',lineHeight:1,
                          boxShadow:'0 0 0 1.5px '+NEUTRAL.paper}}>
                          {m.isNew?'NEW':m.move>0?'▲'+m.move:m.move<0?'▼'+Math.abs(m.move):'='}</div>}
                      </div>
                      {/* Rank under the poster rather than over it: nothing is hidden, and the
                          number sits closer to its own film than to any neighbour. */}
                      <div style={{fontSize:11,fontWeight:600,color:N.inkSoft,textAlign:'center',marginTop:6,
                        lineHeight:1.2,fontVariantNumeric:'tabular-nums'}}>{m.r}</div>
                    </div>})}
                </div>}
          </div>
          {top50Evo.gone.length>0&&<div>
            <SectionHead T={N} title="Gone, not forgotten" count={top50Evo.gone.length}/>
            <div className="text-xs mb-2" style={{color:N.muted}}>On the list once, not on the current one. Most recently dropped first.</div>
            <div className="overflow-x-auto"><div style={{minWidth:380}}><table className="w-full text-xs">{head(true)}<tbody>{rows(top50Evo.gone)}</tbody></table></div></div>
          </div>}
        </div>;
      })()}
    </div>}

    {tab==='costs'&&(isAdmin?<div className="space-y-6">
      {costView(subsEditorCard)}<DQPanel T={N} data={dq}/>
    </div>:costView(null))}

    {/* ===== TAGS (admin) ===== */}
    {tab==='tags'&&isAdmin&&<div className="space-y-4">
      <input style={Object.assign({},inputStyle,{width:'100%'})} placeholder="Filter tags..." value={tagSearch} onChange={function(e){sTagSearch(e.target.value)}}/>
      {langParentList}
      {CATS.map(function(cat){var tags=tagGroupedDash[cat];if(!tags||!tags.length)return null;return <div key={cat} className="p-4 mb-3" style={{background:N.surface,border:'0.5px solid '+N.border,borderRadius:4}}><div style={{fontSize:13,fontWeight:500,color:N.inkSoft,marginBottom:8}}>{CI[cat].l} ({tags.length})</div><div className="space-y-0 max-h-64 overflow-y-auto">{tags.map(function(t){return renderTagRow(t,false)})}</div></div>})}
    </div>}
    </TabErrorBoundary>

    <div className="mt-12 pt-4 text-center" style={{borderTop:'0.5px solid '+N.border}}><div style={{fontSize:10,letterSpacing:'0.2em',color:N.mutedSoft,textTransform:'uppercase',fontFamily:fontLabel}}>Babylonian's Letterboxd · {T.name}</div></div>
  </div></div></TouchCtx.Provider>);
}
