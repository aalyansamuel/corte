// Canciones enteras y libres que vienen con la app: qué hay, de quién es y dónde está. El sonido se pide a Wikimedia Commons al usarlas.
export const STYLES = [['top', 'Destacadas'], ['t', 'Trap y phonk'], ['r', 'Rap'], ['p', 'Pop'], ['d', 'Dance'], ['l', 'Lo-fi'], ['f', 'R&B y funk'], ['k', 'Rock'], ['n', 'Latino'], ['m', 'Memes'], ['c', 'Cine'], ['e', 'Emotiva'], ['a', 'Acústica'], ['s', 'Synthwave'], ['j', 'Jazz'], ['q', 'Clásica'], ['x', 'Navidad']];
const LIC = { 0: 'CC0', p: 'Dominio público', 2: 'CC BY 2.0', '2f': 'CC BY 2.0 FR', 3: 'CC BY 3.0', '3u': 'CC BY 3.0 US', 4: 'CC BY 4.0', s2: 'CC BY-SA 2.0', s3: 'CC BY-SA 3.0', s4: 'CC BY-SA 4.0' };
// de «Artista - 03 - Título (género).ogg» a título y artista
const TAIL = /\s*[([](?=[^)\]]*\b(phonk|garage|hip.?hop|instrumental|music|style|techno|trance|synthwave|rock|pop|house|chillstep|folk|gaming|sport|funk|energetic|electro\w*|midtempo|drone|argofox|audio|song|remake|ambient|type beat|trap|bass|d.?n.?b|lo.?fi|cinematic|official|lyrics?|video|free|cc.by|filmmusic\S*|kevin|macleod|isrc|witch|drift|\d{4})\b)[^)\]]*[)\]]/gi;
export function names(file) {
  const s = file.replace(/\.[a-z0-9]{3,4}$/i, ''), t = s.replace(TAIL, '').replace(/\uFE0F/g, '').replace(/[\s,–-]+$/, '').trim(); if (/\(ISRC/.test(s)) return [t, 'Kevin MacLeod'];
  const w = t.split(/\s+[-–~]+\s+/); if (w.length > 1) { if (/^\d+$/.test(w[1]) && w[2]) w.splice(1, 1); return [w.slice(1).join(' - '), w[0]]; }
  const m = /^(.+) by ([^()]+)$/i.exec(t); return m ? [m[1], m[2]] : [t, ''];
}
// la carpeta de un archivo sale de su nombre; lo que no es MP3 está también convertido a MP3
export function link(file, dir) { const f = encodeURIComponent(file.replace(/ /g, '_')), at = `${dir[0]}/${dir}/${f}`; return 'https://upload.wikimedia.org/wikipedia/commons/' + (/\.mp3$/i.test(file) ? at : `transcoded/${at}/${f}.mp3`); }
export function songs() {
  return DATA.split('\n').map((l) => { const [st, file, dir, len, lic, t, a] = l.split('|'), [title, artist] = t ? [t, a] : names(file); return { id: 'wm' + file, src: 'free', st, title, artist, len: +len, license: LIC[lic], preview: link(file, dir) }; });
}
export const TOP = [0,142,475,1,226,336,94,818,2,144,476,46,3,143,627,5,93,227,47,376,748,416,511,6,149,337,477,145,819,750,95,49,417,228,512,4,749,479,147,96,820,232,338,45,377,628,480,146,8,821,513,9,148,421,788,7,751,629,10,481]; // las destacadas, por su línea
// estilos|archivo|carpeta|segundos|licencia, y título|artista si no salen del nombre del archivo. En cada estilo, por orden de aparición
const DATA = `tr|NEFFEX - Fight Back.oga|d4|197|3
t|Infraction, Emerel Gray - Inferno (Brazilian Funk Sport).ogg|4a|104|3
tr|NEFFEX - Go Down Swinging (Copyright Free).opus|ef|179|3
t|Soulker - Clouds (Cloud Rap Instrumental).opus|d7|215|s3
tr|NEFFEX - Hustlin' (Copyright Free).opus|91|142|3
t|Alexi Action, Dedpled - Negative (Phonk House).opus|dd|136|3
tr|NEFFEX - Born A Rockstar (Copyright Free).opus|ce|205|3
t|Infraction, Alexi Action, Dedpled - Kick Me.opus|7b|138|3
tr|NEFFEX - Addict (Copyright Free).opus|33|197|3
t|C152 - night aesthetics.opus|9d|162|s3
tr|NEFFEX - Manifest It (Copyright Free).opus|39|187|3
t|KRSHMVRK1, Alexi Action - Krush Me (Phonk Krushfunk).opus|c5|111|3
tr|NEFFEX - Don't Wanna Let Myself Down (Copyright Free).opus|2c|155|3
t|Emerel Gray, Alexi Action - Mete Brasa (Brazilian Funk).opus|b4|123|3
tr|NEFFEX - Dreaming On (Copyright Free).opus|f8|162|3
t|Soulker - Memories (Cloud Rap Instrumental Xavier Wulf Type Beat).opus|51|171|s3
tr|NEFFEX - Tell Me That I Can't ️(Copyright Free).opus|75|177|3
t|Infraction, AleXZavesa, Alexi Action - Unholy Blood (Sport Cyberpunk Gaming).ogg|80|138|3
tr|NEFFEX - Just Breathing (Copyright Free).opus|e4|218|3
t|Alexi Action - Nightmare (Atmospheric Hip-Hop-Phonk).ogg|dc|157|3
tr|NEFFEX - The Itch (feat. Josh A) (Copyright Free).opus|87|166|3
t|WhiteWhyne - current (Phonk x Synthwave Instrumental, Dark & Atmospheric Beats).opus|f5|142|3|Current|WhiteWhyne
tr|NEFFEX - How's It Supposed To Feel (Copyright Free).opus|b4|186|3
tn|Aerolínea imposible - (extendida).ogg|45|199|s4|Aerolínea imposible|ProtoplasmaKid
t|Audial - Arabian Riches.ogg|f0|247|s3
t|WinnieTheMoog - Street Trap.ogg|e1|87|4
t|Everytrackanessay - Barely Alive.wav|ea|111|4
t|DarkNexal - Welcome To The Cyberspace (Midtempo-Cybertrap).opus|be|168|3
t|Infraction – Behind (Cyberpunk Future Electro).opus|ff|203|3
t|Alex-Productions - Hidden (Aggressive Electro Cyberpunk Midtempo).opus|80|202|3
t|DarkNexal - Truth (Midtempo-Bass).opus|c9|125|3
t|Infraction – A.I. (Cyberpunk Energetic).opus|02|238|3
t|KRSHMVRK1, Alexi Action - Ufo (Krushfunk Phonk).opus|7e|269|3
t|Alexi Action - Passion (Atmosphere Phonk).opus|5d|172|3
t|Infraction – No Escape (Cyberpunk-Dynamic-Dark-Sport style).opus|71|222|3
t|C152 - world peace.opus|3f|142|s3
t|Alexi Action - Ghost (Abstract Electronic Drift).opus|57|136|3
t|Soulker - Calm (Cloud Rap Instrumental).opus|97|240|s3
t|C152 - no time to wait.opus|7c|112|s3
t|Razrfish - Mocassins.opus|b5|224|3
t|BLVCK CHVLK - Let Go (Witch House).opus|52|219|s3
t|C152 - Endless Dreams.opus|0b|118|s3
t|Matcukito Kioto & c152 - it was the longest night of my life.opus|f5|131|s3|it was the longest night of my life|Matcukito Kioto y C152
t|Alex-Productions - Evil (Dark Midtempo).opus|61|113|3
t|C152 - La Proxima Vez (ft. Ashesndreams).opus|7c|147|s3|La Próxima Vez (ft. Ashesndreams)|C152
r|Hi-Rez - 12 - Never Enough Ft Kinetics Prod Cherne.ogg|89|249|4|Never Enough Ft. Kinetics|Hi-Rez
r|Tricky Diesel - 03 - Bullit.ogg|56|166|3
r|Kellee Maize - 09 - Listen.ogg|a1|184|3
r|BrokeMC - 04 - Every Damn Day People.ogg|b2|318|3u
r|Jordan Sinclair - 05 - Good There.ogg|e5|221|4
rf|Nangdo - Just Begun.ogg|7a|141|4
r|Hi-Rez - 05 - Dark Thoughts Prod Joel Johnston.ogg|5d|207|4|Dark Thoughts|Hi-Rez
r|Tricky Diesel - 11 - Still Balling.ogg|c2|166|3
r|Kellee Maize - 06 - Nakturnal.ogg|37|171|3
r|SK - Shayla - Calling for you.ogg|ac|212|4
r|Yshwa - 09 - To Be.ogg|58|195|4
r|JBlanked - 04 - Been On.ogg|9b|283|4
r|Evan Schaeffer - 05 - Portal.ogg|45|168|4
r|BoyHoodBuchi - 04 - I.ogg|1e|208|4
r|Kellee Maize - 05 - Raja.ogg|ff|203|3
r|SK - 02 - All of me.ogg|8e|173|4
r|Yshwa - 06 - Dope Man.ogg|31|172|4
r|Kellee Maize - 01 - In Tune.ogg|88|191|3
r|BrokeMC - 02 - Doom Days.ogg|3c|170|3u
r|Ozzy Jock - The Whole Ten.ogg|27|219|4
r|Kellee Maize - 08 - Internal Trouble.ogg|1f|359|3
r|SK - 07 - Runnin out of time.ogg|f4|146|4
r|BrokeMC - 09 - Follow That.ogg|44|309|3u
r|Kellee Maize - 06 - Please Remember.ogg|c9|252|3
r|SK - 14 - WAITING FOR THAT MOMENT.ogg|5d|254|4|Waiting For That Moment|SK
r|Tricky Diesel - 09 - My Love.ogg|70|122|3
r|Kellee Maize - 04 - Yesterday.ogg|2d|179|3
r|Jordan Sinclair - 02 - The GetBack.ogg|e1|174|4
r|Yshwa - 05 - Bakery.ogg|89|259|4
r|Kellee Maize - 02 - 2012.ogg|6f|206|3
r|SK - 09 - Still Living.ogg|57|218|4
rf|Nangdo - Rotation.ogg|b5|159|4
r|Evan Schaeffer - 09 - Sisyphus.ogg|6e|222|4
r|SK - 11 - no emotions.ogg|b9|129|4
r|Yshwa - 04 - Silver Haze.ogg|34|195|4
r|Hi-Rez - 08 - Momma Ft Kyle B Prod A-Rayz.ogg|21|171|4|Momma Ft. Kyle B|Hi-Rez
r|C Scott - 17 - Steak Fingers.ogg|e3|196|3|Steak Fingers|C. Scott
r|Tricky Diesel - 04 - Yup.ogg|9c|166|3
r|SK - 01 - Pennies For My Thoughts.ogg|b1|170|4
r|Malachi - 01 - Panic Room.ogg|f9|250|4
r|Tricky Diesel - 01 - Dont You Worry.ogg|a7|177|3|Don't You Worry|Tricky Diesel
r|SK - 10 - Lights it was you and I.ogg|21|264|4|Lights, it was you and I|SK
r|C Scott - 06 - Belview.ogg|ec|157|3|Belview|C. Scott
r|BoyHoodBuchi - 02 - Disco From The Clouds.ogg|97|205|4
rf|Nangdo - Trying Hard.ogg|05|115|4
r|Drake Stafford - Casets.ogg|42|171|4
r|Cyrus - 03 - Pneuma.ogg|14|299|4
rf|Nangdo - Intro.ogg|78|116|4
p|Aviators - Just Like You.ogg|9d|266|3
pa|Josh Woodward - 17 - Little Tomcat.ogg|ce|198|3
p|Silent Partner - Bet On It.ogg|20|198|3
p|Quiet Music for Tiny Robots - 02 - Online Love feat Sabrina Braswell.ogg|d6|265|4
p|Fred Mug - Troublesome.opus|f0|156|3
p|Mise Darling - 04 - Love Me Just Tonight.ogg|5e|277|4|Love Me, Just Tonight|Mise Darling
p|Shy & Pianoбой - Цілуй Мене.opus|83|202|3
pa|Josh Woodward - 23 - Branches.ogg|95|298|3u
p|Elysian Bailey - 02 - Every Time.ogg|5f|240|4
pa|Infraction – Never Alone (Acoustic Indie Folk).opus|b6|147|3
pk|Portrayal - 07 - Rooms.ogg|61|195|4
p|Josh Woodward - 25 - Orbit.ogg|4a|152|4
p|Uplifting Electronic Indie by WinnieTheMoog.ogg|ac|167|4
p|Pianoбой - Я можу все.opus|db|276|3
p|Evan Schaeffer - 12 - Anthem.ogg|b7|184|4
p|Josh Woodward - 09 - Perfect.ogg|68|171|4
p|Sascha Ende - Total Happy Up And Sunny (cc-by) (filmmusic.io).ogg|45|191|4
p|New Beautiful Day by WinnieTheMoog.ogg|6c|129|s4
p|Pianoбой feat. Alina Pash - Перша леді.opus|a1|204|3
p|Pianoбой - Айсберги (audio).opus|e6|192|3
p|Sascha Ende - Afterparty Review (cc-by) (filmmusic.io).mp3|8e|131|4
p|Quiet Music for Tiny Robots - 04 - Watching You Watching Me feat Andrew Purcell.ogg|2e|203|4
pa|Josh Woodward - 11 - Memory Replaced.ogg|cb|260|3u
p|Evan Schaeffer - 09 - Around the Bend.ogg|18|192|4
p|Quiet Music for Tiny Robots - 05 - Tiny Robot Armies.ogg|7a|242|4
p|Josh Woodward - 19 - Follow the Road.ogg|e9|297|3u
p|Evan Schaeffer - 04 - Riser.ogg|31|184|4
p|Telepathic Teddy Bear - 09 - Every Time The Son Leaves.ogg|d5|230|4
p|Josh Woodward - 21 - Aimless.ogg|b2|176|4
p|Evan Schaeffer - 17 - Bounce.ogg|e7|206|4
pk|Portrayal - 02 - Never Adjusted.ogg|ec|236|4
p|Elysian Bailey - 01 - Come Home.ogg|e3|282|4
p|Evan Schaeffer - 02 - Blink.ogg|d3|158|4
pk|Portrayal - 04 - Black Water.ogg|f0|246|4
p|Mark Castle - 01 - Show and Tell.ogg|52|188|4
p|Evan Schaeffer - 15 - Sister N Law.ogg|ad|211|4
p|Quiet Music for Tiny Robots - 09 - You Were My Robot Lover.ogg|da|171|4
pk|Mack Aroni - 03 - Killing Time Liking You.ogg|7d|166|4
p|Telepathic Teddy Bear - 02 - The Music In My Headphones.ogg|b4|286|4
pk|Komiku - 07 - The truth about your story.ogg|10|164|0
p|Timecrawler 82 - 04 - Palms and Seagulls.ogg|1f|290|4
p|Telepathic Teddy Bear - 03 - The Churches.ogg|3c|274|4
pk|Portrayal - 03 - On Wire.ogg|e1|188|4
p|Mise Darling - 01 - Fucks With Me.ogg|ad|166|4
p|Mercury and the Architects - 03 - Life We Found.ogg|c3|283|4
p|Portrayal - 05 - Universal Libraries.ogg|a6|244|4
p|Mise Darling - 12 - Typewriter.ogg|64|211|4
p|Soft and Furious - 03 - Lucidity.ogg|ed|209|0
p|Soft and Furious - 06 - Mermaid Butterfly.ogg|1c|208|0
d|A Himitsu - Adventures (Argofox).mp3|5a|224|3
dp|Infraction - Dance (Upbeat Creative Future Pop).ogg|ad|165|3
d|Miss You - PIKASONIC-440600472.mp3|17|235|3|Miss You|PIKASONIC
d|Franz & Alex Productions - Phoenix (Motivational Slap House).opus|4f|138|s3
d|Stoto - I Never Really Cared.ogg|16|261|3
d|JXEY – Mandem (bru-c x drum and bass type beat).opus|75|225|3
d|Sappheiros - Fading (Remake) (Drum and Bass).opus|2c|197|4
dp|Jens East - 01 - I Wont Fall In Love feat MaryLinn.ogg|ee|181|4|I Won't Fall In Love (feat. MaryLinn)|Jens East
d|DarkNexal - NETRUNNER (Drum & Bass).opus|a6|203|3
d|ᴼᴬᵇᵉᵃᵗˢ - I Need U (Deep House Instrumental Vocal Deep Slap House Type Beat).opus|43|204|s3|I Need U|OA Beats
d|TwistBit - Funkk.opus|ed|319|3
d|New Start! - PIKASONIC-422729382.mp3|08|252|3|New Start!|PIKASONIC
d|Digital Mix Maestro - Time Altitudes (Uplifting Trance).opus|df|196|3
d|Vexento - Now.ogg|8d|351|4
d|JXEY - Drive-by (drum and bass type beat in style of Mr Traumatik & Bru-C).oga|d2|225|3
d|Tropical Island House by Sascha Ende.mp3|ee|128|4
d|ᴼᴬᵇᵉᵃᵗˢ - Universe.opus|28|204|s3|Universe|OA Beats
d|HEAD SPLITTER - Neuropunk.opus|f8|298|3
d|Raspberrymusic - Sport Music (Future Bass).ogg|38|94|4
d|Stoto - Late Night.opus|f7|370|3
d|Cosmic Dust Bin - Interstellar (Trance).opus|83|207|3
d|Savfk - Stronger.wav|e8|225|4
d|Stoto - Still Can't Sleep.opus|ba|372|3
df|Loyalty Freak Music - 08 - Last Energy For The Day.ogg|ad|146|0
d|Ouroboros (ISRC USUAN1400007).mp3|69|162|3
d|Buddha - Kontekst (No Copyright Music).ogg|b1|209|s3
d|Tranceverse by Sascha Ende.ogg|03|296|4
d|Cut and Run (ISRC USUAN1100851).mp3|b1|215|3
d|Speed Energy by WinnieTheMoog.ogg|2f|105|4
d|Dance House 2 by Frank Schröter.ogg|71|184|4|Dance House 2|Frank Schroeter
d|Robobozo (ISRC USUAN1700061).mp3|e4|206|3
d|MokkaMusic - Industrial (Midtempo Dark Techno).opus|25|179|3
d|Chillhouse by Frank Schroeter.ogg|fb|160|4
d|Tech Live (ISRC USUAN1700030).mp3|dd|228|3
d|Stoto - If I Could Turn Back Time.opus|52|307|3
d|JXEY – Who You Are.opus|91|178|3
d|Digital Lemonade (ISRC USUAN1700010).mp3|a5|180|3
d|Sonatema - Tropical obscure.wav|55|216|0
d|Jason Shaw - Fat Caps.ogg|ae|178|3u
d|Mega Hyper Ultrastorm (ISRC USUAN1700003).mp3|32|193|3
d|Sonatema - Locura.wav|db|252|0
d|Jason Shaw - Forever Believe.ogg|11|162|3u
d|Rocket Power (ISRC USUAN1600038).mp3|09|154|3
d|Sonatema - Hermosa mirada.wav|4a|211|0
d|UncleBibby - 01 - Sillable.ogg|3a|130|4
d|Cyborg Ninja (ISRC USUAN1600008).mp3|17|180|3
d|Sonatema - Snob.wav|b9|199|0
d|UncleBibby - 05 - Brutish.ogg|0a|132|4
d|Mighty Like Us (ISRC USUAN1500082).mp3|50|241|3
d|Sonatema - El mundo se rompe.wav|b9|180|0
d|Computer Music All-Stars - Wheres My Jetpack.ogg|6f|174|4|Where's My Jetpack?!|Computer Music All-stars
d|EDM Detection Mode (ISRC USUAN1500026).mp3|94|366|3
d|Sonatema - Bailando con Kuato.wav|61|274|0
d|UncleBibby - 02 - Sunshiner TWOPLUSFADE mix.ogg|cf|211|4|Sunshiner (TWOPLUSFADE mix)|UncleBibby
d|Electro Cabello (ISRC USUAN1400048).mp3|a0|191|3
d|BoxCat Games - 04 - B-3.ogg|d0|186|3
d|Komiku - 21 - Poupi on a scooter.ogg|f0|68|0
d|Pamgaea (ISRC USUAN1300036).mp3|ce|169|3
d|BoxCat Games - 13 - Rolling.ogg|f3|203|3
d|UltraCat - 01 - Disco High.ogg|db|277|3
d|Go Cart (ISRC USUAN1300006).mp3|09|213|3
d|BoxCat Games - 06 - Young Love.ogg|46|165|3
dj|UncleBibby - 03 - Catatronic.ogg|b2|139|4
d|Disco con Tutti (ISRC USUAN1200091).mp3|98|236|3
d|BoxCat Games - 19 - Mission.ogg|9a|81|3
d|Komiku - 48 - Princess Cheese Burger.ogg|bf|84|0
d|Electrodoodle (ISRC USUAN1200079).mp3|5c|166|3
d|Moon Veil - 05 - Up There.ogg|23|272|3
d|Jason Shaw - Sk8board.ogg|fb|126|3u
d|Future Gladiator (ISRC USUAN1200051).mp3|59|217|3
d|Jens East - 01 - Nightrise.ogg|f4|190|4
d|Jason Shaw - Pyramids.ogg|61|150|3u
d|RetroFuture Dirty (ISRC USUAN1200041).mp3|05|206|3
d|Nihilore - 06 - Dissent.ogg|d0|294|3
d|Andrew Codeman - 01 - Tired traveler on the way to home.ogg|6e|120|3
d|RetroFuture Clean (ISRC USUAN1200040).mp3|00|206|3
d|Nihilore - 09 - Crux.ogg|8f|329|3
df|Loyalty Freak Music - 02 - Dance Robot ACTIVATE.ogg|6e|159|0
d|Beachfront Celebration (ISRC USUAN1200022).mp3|a8|187|3
d|Nihilore - 04 - Set Fire to Creation.ogg|13|349|3
d|Andrew Codeman - 06 - Sunset.ogg|63|268|3
d|Show Your Moves (ISRC USUAN1100751).mp3|09|215|3
d|Funkorama (ISRC USUAN1100474).mp3|cf|201|3
d|Dance Monster (ISRC USUAN1100272).mp3|a4|200|3
l|Purrple Cat - Crescent Moon.ogg|51|143|4
l|Raspberrymusic - Lofi Hip Hop Upbeat.ogg|ad|134|4
l|Purrple Cat - Green Tea.ogg|a0|197|4
l|DreamHeaven - Aesthetic.ogg|54|202|4
l|Purrple Cat - Alley Cat.ogg|c6|176|4
l|Sappheiros - Perspective (Lofi Hip Hop).ogg|09|137|3
l|Broke For Free - 05 - Something Elated.ogg|e6|235|3u
l|Purrple Cat - Bloom.ogg|b5|151|4
l|Kuromaru ft .hereafter - ’laxin (Lo Fi Background Music).ogg|57|104|3|’laxin|Kuromaru
l|Schlatt's Basement - Lud and Schlatts Musical Emporium.ogg|59|89|3|Schlatt's Basement|Lud and Schlatts
l|Sad Ending.ogg|a4|151|4|Sad Ending|Purrple Cat
l|Lo-fi by PetroVenus.mp3|69|412|s3
l|25th Hour by Lud and Schlatts Musical Emporium.ogg|e8|83|3|25th Hour|Lud and Schlatts
l|Happy-Frog.wav|76|136|s4|Happy Frog|Happiest Boy
l|Lofi music 001.wav|f5|166|0|Lofi 001|Luisalvaz
l|Dentist's Office - Lud and Schlatts Musical Emporium.ogg|1a|124|3|Dentist's Office|Lud and Schlatts
l|Purrple Cat - A Short Walk With You.ogg|09|91|4
ls|Little Glass Men - 12 - Open Door.ogg|f3|288|4
l|Sunset Pier - Lud and Schlatts Musical Emporium.ogg|53|161|3|Sunset Pier|Lud and Schlatts
l|Purrple Cat - It Was Just A Dream.ogg|2f|148|4
l|Ondrosik - 05 - Love is over.ogg|b4|237|4
l|2AM - Lud and Schlatts Musical Emporium.ogg|c4|112|3|2AM|Lud and Schlatts
l|Purrple Cat - Remembering Something I Forgot.ogg|d8|76|4
lj|Andy G Cohen - 07 - Bathed in Fine Dust.ogg|83|171|4|Bathed in Fine Dust|Andy G. Cohen
lk|Jon Worthy and the Bends - 02 - Help Me.ogg|76|237|4
l|Purrple Cat - Learning to Love Myself.ogg|8c|233|4
l|Andy G Cohen - 07 - A Human Being.ogg|84|197|4|A Human Being|Andy G. Cohen
l|Ondrosik - 08 - Procrastination.ogg|bb|218|4
l|Purrple Cat - Saturday Morning.ogg|e2|108|4
la|Andy G Cohen - 10 - Warmer.ogg|d8|134|4|Warmer|Andy G. Cohen
lk|Jon Worthy and the Bends - 03 - Have It Your Way.ogg|ff|211|4
l|Purrple Cat - Sometimes I Feel Like I'm Stuck in Limbo.ogg|a1|180|4
ls|Little Glass Men - 02 - I Dare You.ogg|ea|170|4
ls|Nihilore - 12 - Facticity.ogg|38|265|3
l|Bookworm.ogg|96|193|4|Bookworm|Purrple Cat
lk|Komiku - 03 - In the restaurant.ogg|01|150|0
lk|Jon Worthy and the Bends - 09 - So Alive.ogg|72|264|4
l|Fake Mustache.ogg|31|214|4|Fake Mustache|Purrple Cat
lsp|Evan Schaeffer - 01 - Smoke.ogg|fe|206|4
l|Little Glass Men - 04 - Mai Tai Beach.ogg|3b|223|4
l|Purrple Cat - Forget-Me-Not.ogg|74|161|4
l|Loyalty Freak Music - 31 - Coexistenz.ogg|70|156|0
l|Vienna Ditto - Whatever Comes My Way.ogg|07|180|4
l|Purrple Cat - Frolic.ogg|e4|163|4
lj|Revolution Void - 09 - The Narrative Changes.ogg|f7|138|3
ld|Broke For Free - 06 - High School Snaps.ogg|bf|271|3
l|Purrple Cat - Up All Night.ogg|ae|68|4
l|Loyalty Freak Music - 07 - Monarch of the street.ogg|81|224|0
ld|Broke For Free - 05 - Hella.ogg|5b|269|3
l|Purrple Cat - Squeaky Computer Chair.ogg|f7|145|4
l|Loyalty Freak Music - 05 - The candle.ogg|29|248|0
ld|Broke For Free - 07 - At The Count.ogg|a5|247|3
l|Purrple Cat - Now or Never.ogg|1e|197|4
l|Revolution Void - 08 - The Simulation Hypothesis.ogg|f0|313|3
l|BOPD - 6605.ogg|19|176|3|6.6.05|BOPD
l|Purrple Cat - There Was Nothing I Could Do.ogg|9f|132|4
l|Loyalty Freak Music - 04 - Dirty shoes blues.ogg|c2|184|0
l|Lawrence Grey - 48 - The St Marks Shake.mp3|1e|123|3|The St. Marks Shake|Lawrence Grey
l|Purrple Cat - I'm Lost but That's Ok.ogg|85|159|4
l|Loyalty Freak Music - 08 - I care.ogg|e4|212|0
l|BOPD - aint no thing.ogg|d1|214|3
l|Purrple Cat - Walking to the Park at 3 A.M.ogg|53|202|4
l|Loyalty Freak Music - 17 - Summer Pride.ogg|64|173|0
l|Broke For Free - 02 - Calm The Fuck Down.mp3|bf|275|3
l|Purrple Cat - Stale Cookies Still Taste Pretty Good.ogg|68|187|4
l|Revolution Void - 02 - Time Flux.ogg|98|236|3
l|Broke For Free - 01 - Nothing Like Captain Crunch.ogg|18|310|3
l|Purrple Cat - Box of Kittens.ogg|c2|197|4
l|Benedek - 11 - Dial My Number.ogg|60|108|3
l|BOPD - 21205 elevator.mp3|b1|173|3|2.12.05 elevator|BOPD
l|Purrple Cat - Questioning the Universe.ogg|bc|178|4
l|Yuichiro Fujimoto - 73 - The Boys.ogg|e2|119|3
l|1000 Names - 02 - Rio.ogg|01|120|3
l|Purrple Cat - I Can't Breathe.ogg|69|113|4
l|Revolution Void - 04 - Tree Tenants.ogg|c3|290|3
l|Purrple Cat - Goodbye, I Hope We Meet Again.ogg|c3|201|4
l|Purrple Cat - Hiding in My Room Until Everyone Leaves.ogg|65|143|4
l|Purrple Cat - I Miss You.ogg|79|146|4
l|Purrple Cat - Loading Screen.ogg|15|155|4
l|Purrple Cat - Taking a Bath and Jumping Into Bed.ogg|c8|153|4
l|Purrple Cat - Beach Resort.ogg|c6|130|4
l|Purrple Cat - Disassociate.ogg|4d|179|4
l|Purrple Cat - Foggy Window.ogg|85|193|4
l|Purrple Cat - Riding My Bike to the End of the World.ogg|31|113|4
l|Happy.ogg|00|150|4|Happy|Purrple Cat
l|Coffee Jelly.ogg|a2|129|4|Coffee Jelly|Purrple Cat
l|I Have Too Many Feelings.ogg|f9|195|4|I Have Too Many Feelings|Purrple Cat
l|Tiny Ballerina.ogg|a6|178|4|Tiny Ballerina|Purrple Cat
l|Purrple Cat - Festival of Lights.ogg|a6|195|4
l|Purrple Cat - Cold Hands.ogg|24|179|4
l|Purrple Cat - Shopping Spree.ogg|04|136|4
l|Purrple Cat - Equinox.ogg|f6|140|4
l|Purrple Cat - Flourish.ogg|b1|157|4
l|Purrple Cat - Wild Strawberry.ogg|1f|161|4
l|Purrple Cat - Can't Sleep.ogg|90|173|4
l|Purrple Cat - Star Bright.ogg|14|150|4
l|Purrple Cat - Streetlights.ogg|2f|139|4
l|Purrple Cat - Time to Think.ogg|17|179|4
l|Purrple Cat - Wish You Were Here.ogg|39|166|4
l|Purrple Cat - I Thought We'd Be Friends Forever.ogg|bb|139|4
l|Purrple Cat - Cold & Rainy.ogg|45|163|4
l|Purrple Cat - Let's Go Shopping.ogg|2a|116|4
l|Purrple Cat - It's Going to Be a Good Day.ogg|3d|138|4
l|Purrple Cat - Trying Something New.ogg|94|170|4
l|Purrple Cat - The Last Day I Saw You.ogg|b1|177|4
l|Purrple Cat - Indigo Dreams.ogg|8c|179|4
l|Purrple Cat - This Feeling.ogg|7c|166|4
l|Purrple Cat - Cloud Watching.ogg|8c|168|4
l|Purrple Cat - Opening the Window for Some Fresh Air.ogg|47|100|4
l|Purrple Cat - Brain Fog.ogg|14|139|4
fp|Infraction - Sax Beat (Funk Retro Upbeat).opus|69|144|3
f|Amarià - Funky Souls (2019).mp3|2e|163|3
f|Mahogany Marie - Kick Back.ogg|5e|220|4
f|Upbeat Forever (ISRC USUAN1500063).mp3|18|195|3
f|Pierce Murphy - 02 - Just Give It Time.ogg|e9|244|4
f|Luce Lutu - 06 - Them Diamonds.ogg|49|260|4
f|Funky Chunk (ISRC USUAN1500054).mp3|a2|239|3
f|Smooth Lovin (ISRC USUAN1700077).mp3|99|259|3
f|TRG Banks - 06 - Night Sun.ogg|a8|169|0
f|Jesse Spillane - 13 - Call for Surrender.ogg|93|276|4
f|Groove Grove (ISRC USUAN1200054).mp3|73|206|3
fj|Pierce Murphy - 05 - Hey Mercy.ogg|4e|359|4
f|Jesse Spillane - 06 - Untitled.ogg|82|286|4
f|Got Funk (ISRC USUAN1200005).mp3|be|281|3
f|Pierce Murphy - 03 - Try To Be Nice.ogg|e9|259|4
f|Jesse Spillane - 02 - Face Punch.ogg|ed|172|4
fj|Cool Vibes (ISRC USUAN1100863).mp3|68|218|3
fd|Loyalty Freak Music - 01 - Roller Fever.ogg|7c|146|0
f|Jesse Spillane - 01 - Super Bubbly.ogg|10|143|4
f|Hustle (ISRC USUAN1100793).mp3|af|121|3
f|Pierce Murphy - 06 - Will You Whisper.ogg|e2|299|4
f|Jesse Spillane - 12 - Rudolf Steiners Favorite Television Program.ogg|6c|185|4|Rudolf Steiner's Favorite Television Program|Jesse Spillane
f|Zap Beat (ISRC USUAN1100669).mp3|0f|118|3
f|Luce Lutu - 07 - Seatown2LA.ogg|80|202|4
f|Jesse Spillane - 05 - Cityscape Backdrop.ogg|ff|180|4
f|Flutey Funk (ISRC USUAN1100519).mp3|04|215|3
f|Nangdo - Get Away.ogg|09|133|4
f|Jesse Spillane - 09 - New Jersey.ogg|4e|227|4
f|Harmful or Fatal (ISRC USUAN1100210).mp3|71|331|3
f|Luce Lutu - 02 - The Juice.ogg|b8|222|4
f|Nangdo - The Look.ogg|05|155|4
f|Sax, Rock, and Roll (ISRC USUAN1100086).mp3|70|205|3
f|Semi-Funk (ISRC USUAN1100083).mp3|94|128|3
f|Nangdo - Foolin.ogg|37|142|4|Foolin'|Nangdo
f|Shades of Spring (ISRC USUAN1100080).mp3|13|187|3
f|Style Funk (ISRC USUAN1100058).mp3|45|307|3
f|C-Funk (ISRC USUAN1100001).mp3|61|170|3
f|Mining by Moonlight (ISRC USUAN1200089).mp3|a9|204|3
f|Slow Burn (ISRC USUAN1100609).mp3|04|229|3
f|Bama Country (ISRC USUAN1100359).mp3|0c|212|3
k|MokkaMusic - Outlaws (Vintage Surf Rock, Tarantino Style).opus|5f|130|3
k|MokkaMusic - Exotic Jam (Psychedelic 70s Rock - Exotic Psychedelic Rock Jam).ogg|9c|266|3
k|Savfk - Eight Mountains.wav|a9|364|4
k|Metalmania (ISRC USUAN1700023).mp3|34|190|3
k|Melo Rock 8 by Sascha Ende.ogg|73|74|4
k|Riptide (ISRC USUAN1100095).mp3|ae|333|3
k|Sascha Ende - Schools Out.ogg|29|182|4
k|Guts and Bourbon (ISRC USUAN1400032).mp3|cf|209|3
k|Kuromaru - Alone (Post-Rock Background Music).opus|c8|219|3
k|Malicious (ISRC USUAN1700045).mp3|8d|223|3
ka|Andy G Cohen - 03 - Monkeybars.ogg|f3|150|4|Monkeybars|Andy G. Cohen
kj|Jesse Spillane - 11 - Number 0.ogg|8d|157|4
k|Brittle Rille (ISRC USUAN1200047).mp3|dc|229|3
ka|Andy G Cohen - 10 - Worky Worky.ogg|02|195|4|Worky Worky|Andy G. Cohen
k|Juanitos - Del Carnaval.ogg|c1|240|2f
k|Nerves (ISRC USUAN1100698).mp3|c6|172|3
kj|Jesse Spillane - 03 - Molten Snow.ogg|ca|153|4
k|Juanitos - 06 - Exotica.ogg|1f|225|2f
k|Noise Attack (ISRC USUAN1100629).mp3|fe|155|3
kj|Punk Rock Opera - 03 - Aftermath.ogg|9e|192|4
k|Komiku - 07 - Sexy Time.ogg|42|130|0
k|Dirt Rhodes (ISRC USUAN1100542).mp3|a3|120|3
kj|Kitchenromance - my bloody beating heart.ogg|37|164|4|my bloody beating heart|kitchenromance
kj|Punk Rock Opera - 06 - Alone.ogg|55|192|4
k|Big Rock (ISRC USUAN1100305).mp3|c3|231|3
k|King Crozier - 02 - Full Bloom.ogg|63|282|4|Full Bloom|King & Crozier
kj|Punk Rock Opera - 07 - The Deal.ogg|4b|257|4
k|Neolith (ISRC USUAN1100140).mp3|d3|167|3
k|Semaphore - Destroying the Evidence.ogg|4e|288|4
k|Jon Worthy and the Bends - 06 - A Life I Believe.ogg|68|169|4
k|Hard Boiled (ISRC USUAN1700076).mp3|96|181|3
k|Punk Rock Opera - 02 - Guitar Lessons.ogg|cd|162|4
k|Jesse Spillane - 05 - All Humans.ogg|3a|174|4
k|Mountain Emperor (ISRC USUAN1700012).mp3|45|200|3
k|Komiku - 05 - Face to face tension.ogg|84|67|0
k|Fog Lake - 10 - pretty lights.ogg|d8|107|4
k|Inspired (ISRC USUAN1600022).mp3|a1|286|3
k|Ready Aim Fire (ISRC USUAN1500002).mp3|62|217|3
k|Exhilarate (ISRC USUAN1300028).mp3|55|145|3
k|Chipper Doodle v2 (ISRC USUAN1100855).mp3|7e|172|3
n|La Noche Total - Belafonte Sensacional.ogg|f9|184|3|La Noche Total|Belafonte Sensacional
n|El zombi flash - 01 - Resiste.ogg|11|240|4
n|No llores, Cumbias - Belafonte Sensacional.ogg|74|182|3|No llores, Cumbias|Belafonte Sensacional
n|El zombi flash - 06 - La receta del diablo.ogg|dc|275|4
n|No Frills Salsa (ISRC USUAN1100133).mp3|b3|167|3
n|Valedor - Belafonte Sensacional.ogg|f1|228|3|Valedor|Belafonte Sensacional
n|No Frills Cumbia (ISRC USUAN1100275).mp3|35|207|3
n|Fuera del amor - Belafonte Sensacional.ogg|77|252|3|Fuera del amor|Belafonte Sensacional
n|Notanico Merengue (ISRC USUAN1100130).mp3|9d|181|3
n|Silva de Alegria - 06 - Vuelve a la Luz.ogg|3a|150|4|Vuelve a la Luz|Silva de Alegría
n|Lo hice por el punk - Belafonte Sensacional.ogg|fc|169|3|Lo hice por el punk|Belafonte Sensacional
n|Zigo - 02 - aeromancias.ogg|a4|227|4
n|Samba Isobel (ISRC USUAN1700071).mp3|13|250|3
n|Bossa Antigua (ISRC USUAN1700069).mp3|60|283|3
n|Zigo - 01 - sensoI.ogg|46|335|4
n|El zombi flash - 05 - La palabra del pueblo debe ser escuchada.ogg|ec|224|4
n|BossaBossa (ISRC USUAN1600055).mp3|49|167|3
n|Zigo - 05 - coda red.ogg|90|173|4
n|El zombi flash - 04 - Subterrneos de guita.ogg|0a|456|4|Subterráneos de guita|El zombi flash
n|Casa Bossa Nova (ISRC USUAN1600012).mp3|70|242|3
n|Zigo - 04 - sensoII.ogg|d0|158|4
n|El zombi flash - 03 - La sobrevivencia.ogg|3d|347|4
n|Spy Glass (ISRC USUAN1500058).mp3|7c|227|3
n|Zigo - 03 - trodal.ogg|c0|193|4
n|El zombi flash - 02 - Nao se deixe enganar instinto animal.ogg|d3|219|4|Não se deixe enganar, instinto animal|El zombi flash
n|Dub Feral (ISRC USUAN1200045).mp3|b6|233|3
n|Silva de Alegria - 04 - Nube y Niebla Melotrn.ogg|78|252|4|Nube y Niebla Melotrón|Silva de Alegría
n|Sácate a la Carretera - Belafonte Sensacional.ogg|8c|283|3|Sácate a la Carretera|Belafonte Sensacional
n|Latin Industries (ISRC USUAN1200015).mp3|d6|201|3
n|Silva de Alegria - 02 - Una Maana Dorada.ogg|93|221|4|Una Mañana Dorada|Silva de Alegría
n|Epic Aris - Belafonte Sensacional.ogg|33|222|3|Epic Aris|Belafonte Sensacional
n|Montego (ISRC USUAN1100808).mp3|f0|206|3
n|Silva de Alegria - 01 - O.ogg|b4|76|4|O|Silva de Alegría
n|Mi barrio mi respalda.ogg|78|97|s4|Mi barrio mi respalda|ProtoplasmaKid
n|Chee Zee Beach (ISRC USUAN1100686).mp3|da|203|3
n|Silva de Alegria - 05 - Veris Bellum Sonus.ogg|ff|279|4|Veris Bellum Sonus|Silva de Alegría
n|Oh Shit! Oh fuck! - Belafonte Sensacional.ogg|4c|174|3|Oh Shit! Oh fuck!|Belafonte Sensacional
n|Tea Roots (ISRC USUAN1100472).mp3|38|280|3
n|Silva de Alegria - 09 - El Sonido de la Vida.ogg|c2|163|4|El Sonido de la Vida|Silva de Alegría
n|Ponte al tiro - Belafonte Sensacional.ogg|8c|188|3|Ponte al tiro|Belafonte Sensacional
n|Tango de Manzana (ISRC USUAN1100404).mp3|7e|182|3
n|Silva de Alegria - 07 - Superoro Quin Conoce el Camino.ogg|26|267|4|Superoro ¿Quién Conoce el Camino?|Silva de Alegría
n|Caramelos de cemento - Belafonte Sensacional.ogg|af|256|3|Caramelos de cemento|Belafonte Sensacional
n|El Magicia (ISRC USUAN1100242).mp3|18|246|3
n|Silva de Alegria - 10 - Primavera en la Guerra del Sonido.ogg|ce|263|4|Primavera en la Guerra del Sonido|Silva de Alegría
n|Torreón - Belafonte Sensacional.ogg|cf|213|3|Torreón|Belafonte Sensacional
n|Maccary Bay (ISRC USUAN1500019).mp3|f1|240|3
n|Silva de Alegria - 03 - El Camino del Alce.ogg|c7|268|4|El Camino del Alce|Silva de Alegría
n|Gazapo - Belafonte Sensacional (song).ogg|95|231|3|Gazapo|Belafonte Sensacional
n|Rollin at 5 (ISRC USUAN1400029).mp3|ba|131|3
n|Quasi Motion (ISRC USUAN1100836).mp3|51|152|3
n|Familiares ricos - Belafonte Sensacional.ogg|dd|162|3|Familiares ricos|Belafonte Sensacional
n|Mandeville (ISRC USUAN1100809).mp3|d2|217|3
n|Laid Back Guitars (ISRC USUAN1100181).mp3|bd|244|3
n|El jam salvaje - Belafonte Sensacional.ogg|3e|170|3|El jam salvaje|Belafonte Sensacional
n|Matt's Blues (ISRC USUAN1100165).mp3|31|167|3
n|Peppy Pepe (ISRC USUAN1100115).mp3|b0|159|3
n|Afuera está que llueve - Belafonte Sensacional.ogg|64|257|3|Afuera está que llueve|Belafonte Sensacional
n|Protofunk (ISRC USUAN1100103).mp3|fd|182|3
m|Monkeys Spinning Monkeys (ISRC USUAN1400011).mp3|e9|125|3
m|Sneaky Snitch (ISRC USUAN1100772).mp3|1f|137|3
m|Scheming Weasel (faster version) (ISRC USUAN1100085).mp3|d2|89|3|Scheming Weasel|Kevin MacLeod
m|Fluffing a Duck (ISRC USUAN1100768).mp3|27|67|3
m|Carefree (ISRC USUAN1400037).mp3|f5|205|3
m|Local Forecast - Elevator (ISRC USUAN1300012).mp3|9f|189|3
m|Wallpaper (ISRC USUAN1100843).mp3|1e|220|3
m|Investigations (ISRC USUAN1100646).mp3|83|94|3
m|Hidden Agenda (ISRC USUAN1200102).mp3|51|135|3
m|Run Amok (ISRC USUAN1400024).mp3|b4|107|3
m|Quirky Dog (ISRC USUAN1500053).mp3|9f|149|3
m|The Builder (ISRC USUAN1400016).mp3|aa|118|3
m|Pixel Peeker Polka - faster (ISRC USUAN1100833).mp3|9b|202|3|Pixel Peeker Polka|Kevin MacLeod
m|Merry Go (ISRC USUAN1100731).mp3|fb|120|3
m|Hyperfun (ISRC USUAN1400038).mp3|04|233|3
m|Life of Riley (ISRC USUAN1400054).mp3|2e|235|3
m|Cipher (ISRC USUAN1100844).mp3|f4|231|3
m|Itty Bitty 8 Bit (ISRC USUAN1100764).mp3|54|194|3
m|Spazzmatica Polka (ISRC USUAN1100721).mp3|ea|96|3
m|Amazing Plan (ISRC USUAN1100737).mp3|67|87|3
m|Overworld (ISRC USUAN1600009).mp3|5d|173|3
m|Happy Happy Game Show (ISRC USUAN1600006).mp3|14|159|3
m|Marty Gots a Plan (ISRC USUAN1500015).mp3|0f|168|3
m|Meatball Parade (ISRC USUAN1500014).mp3|b9|205|3
m|Volatile Reaction (ISRC USUAN1400039).mp3|8c|165|3
m|Pinball Spring (ISRC USUAN1100741).mp3|f6|236|3
m|Kool Kats (ISRC USUAN1100601).mp3|08|201|3
m|Walking Along (ISRC USUAN1100020).mp3|c8|144|3
m|Poppers and Prosecco (ISRC USUAN1700014).mp3|60|194|3
m|Mischief Maker (ISRC USUAN1700009).mp3|85|202|3
m|Rainbows (ISRC USUAN1600063).mp3|b0|219|3
m|Gonna Start (ISRC USUAN1400001).mp3|08|191|3
m|Thatched Villagers (ISRC USUAN1100720).mp3|ec|245|3
m|Sneaky Adventure (ISRC USUAN1100644).mp3|9e|73|3
m|Feelin Good (ISRC USUAN1100475).mp3|34|225|3
m|Plucky Daisy (ISRC USUAN1100110).mp3|15|171|3
c|Impact Prelude (ISRC USUAN1100617).mp3|10|203|3
c|Black Heat WAVby Ross Bugden.ogg|97|120|s4|Black Heat|Ross Bugden
c|Megaepic by Alexander Nakarada.ogg|d4|64|4
c|Crusade (ISRC USUAN1100884).mp3|55|199|3
c|For Tomorrow by Savfk.wav|cb|219|4
c|Five Armies (ISRC USUAN1100875).mp3|1d|156|3
c|Rafael Krux - Uplifting Blockbuster (cc-by) (filmmusic).mp3|c7|136|4
c|Flight Hymn by Ross Bugden.wav|6a|257|4
c|Clash Defiant (ISRC USUAN1600003).mp3|20|376|3
c|Raspberrymusic - Epic Trailer Dramatic.flac|f6|133|3
c|The Impossible by Savfk.wav|4b|273|4
c|Impact Moderato (ISRC USUAN1100618).mp3|a7|76|3
c|Alexander Nakarada - Countdown (cc-by) (filmmusic).mp3|1a|254|4
c|Darkest Child (ISRC USUAN1100783).mp3|fe|239|3
c|Horizon Flare by Alexander Nakarada.ogg|28|102|4
c|Heroic Age (ISRC USUAN1100848).mp3|44|97|3
c|Alexander Nakarada - Catalyst (cc-by) (filmmusic).mp3|b8|350|4
c|Savfk - Odyssey.wav|de|324|4
c|Industrial Cinematic (ISRC USUAN1600047).mp3|00|244|3
c|Sascha Ende - The Big Adventure (cc-by) (filmmusic).ogg|66|184|4
c|Alexander Nakarada - The Return (cc-by) (filmmusic).ogg|53|333|4
c|Killers (ISRC USUAN1600024).mp3|68|305|3
c|Rafael Krux - Inspiring Teaser (cc-by) (filmmusic).mp3|45|128|4
c|Alexander Nakarada - Winter Night (cc-by) (filmmusic).ogg|46|209|4
c|Rynos Theme (ISRC USUAN1600016).mp3|9c|186|3
c|Savfk - The Goldbach Conjecture.wav|49|267|4
c|Alexander Nakarada - Succubus (cc-by) (filmmusic).mp3|b7|305|4
c|Curse of the Scarab (ISRC USUAN1600014).mp3|b2|327|3
c|Rafael Krux - The Epic 2.ogg|4a|171|4
c|Their Finest Hour by Savfk.wav|c2|362|4
c|Anguish (ISRC USUAN1400047).mp3|fe|239|3
c|Justice And Fame by Rafael Krux.ogg|5d|130|4
c|Home Song by Ross Bugden.wav|48|186|4
c|Unseen Horrors (ISRC USUAN1400043).mp3|e7|251|3
c|Reaching The Sky by Alexander Nakarada.ogg|df|108|4
c|The March Of The Final Battle by MusicLFiles.ogg|a4|135|4
c|Come Play with Me (ISRC USUAN1400042).mp3|40|132|3
c|"Something Wicked" (2016), by Ross Bugden.wav|a0|145|4|Something Wicked|Ross Bugden
c|Epic Trailer by Rafael Krux.ogg|86|129|4
c|Lord of the Land (ISRC USUAN1400022).mp3|54|186|3
c|Reverie by Ross Bugden.wav|2b|198|4
c|Traveler-by-alexander-nakarada.mp3|e6|247|4|Traveler|Alexander Nakarada
c|Night of Chaos (ISRC USUAN1300042).mp3|56|210|3
c|Infraction - Landforms.opus|3b|155|3
c|Vindsvept - At the Edge of Silence (Fantasy-Orchestral Music).ogg|51|245|3
c|Black Vortex (ISRC USUAN1300037).mp3|8c|170|3
c|Infraction - Distant (Cinematic Documentary Drone style).opus|7d|147|3
c|Thundering Highlands - Scottish Folk Cinematic - by Sascha Ende.mp3|01|114|4|Thundering Highlands|Sascha Ende
c|Ghost Story (ISRC USUAN1300034).mp3|a5|320|3
c|Vindsvept - Elder Magic (Fantasy Music).ogg|1b|235|3
c|Battlefield Heroes by Sascha Ende.mp3|f1|98|4
c|Echoes of Time v2 (ISRC USUAN1300030).mp3|a8|285|3
c|Vindsvept - In the Flow of Silent Waters (Celtic-Fantasy Music).ogg|58|219|3
c|Rise Of Legends by Sascha Ende (cc by).mp3|da|120|4
c|Hitman (ISRC USUAN1300013).mp3|ea|201|3
c|Vindsvept - The Bridge to the Unseen (Celtic-Folk Music).opus|ae|258|3
c|Scott Buckley - Intervention.oga|4b|258|4
c|All This (ISRC USUAN1300001).mp3|3a|229|3
c|Raspberrymusic - Inspiring Epic.ogg|6b|83|3
c|Scott Buckley - She Moved Mountains.oga|6c|313|4
c|The Descent (ISRC USUAN1200094).mp3|ed|192|3
c|Controlled Chaos (ISRC USUAN1200059).mp3|16|352|3
c|Scott Buckley - Felicity.oga|24|211|4
c|Prelude and Action (ISRC USUAN1100887).mp3|1c|99|3
c|Gathering Darkness (ISRC USUAN1100849).mp3|cf|265|3
c|Scott Buckley - Pathfinder.oga|11|204|4
c|The Cannery (ISRC USUAN1100845).mp3|75|182|3
c|Firebrand (ISRC USUAN1100830).mp3|d3|359|3
c|Scott Buckley - Born Of The Sky.oga|cd|188|4
c|Movement Proposition (ISRC USUAN1100778).mp3|9d|141|3
c|Ghostpocalypse - 6 Crossing the Threshold (ISRC USUAN1100663).mp3|bb|109|3|Ghostpocalypse|Kevin MacLeod
c|Scott Buckley - The Distant Sun (Monomyth 1).oga|01|224|4
c|Lightless Dawn (ISRC USUAN1100655).mp3|5b|380|3
c|Aftermath (ISRC USUAN1100575).mp3|75|193|3
c|'Origami' (Chill Electro-Jazz CC-BY) - Scott Buckley.oga|4e|189|4|Origami|Scott Buckley
c|Majestic Hills (ISRC USUAN1100423).mp3|b6|199|3
c|Folk Round (ISRC USUAN1100357).mp3|58|184|3
c|Scott Buckley - The Vision (Monomyth 4).oga|79|258|4
c|Skye Cuillin (ISRC USUAN1100346).mp3|54|193|3
c|Achaidh Cheide (ISRC USUAN1100340).mp3|ff|134|3
c|Scott Buckley - The Restoration (Monomyth 12).oga|19|188|4
c|Scott Buckley - The Fall (Monomyth 9).oga|dc|383|4
c|Scott Buckley - The Encounter (Monomyth 7).oga|61|307|4
c|Scott Buckley - Computations in a Snowstorm.oga|a5|362|4
c|Scott Buckley - Helios.oga|30|358|4
c|Scott Buckley - Crusader.oga|0b|77|4
c|Scott Buckley - The Old Ones.oga|76|302|4
c|Scott Buckley - Extrapolation.oga|1f|378|4
c|Scott Buckley - Inflection.oga|27|232|4
c|Scott Buckley - The Summoning.oga|88|205|4
c|Scott Buckley - Goliath.oga|3b|382|4
c|Scott Buckley - Life In Silico.oga|3f|236|4
c|Scott Buckley - Terminus.oga|dd|263|4
c|Scott Buckley - The Climb.oga|0b|347|4
c|Scott Buckley - Where Stars Fall.oga|0d|271|4
c|Scott Buckley - Chasing Daylight.oga|e5|274|4
c|Scott Buckley - Jul.oga|a3|208|4
c|Scott Buckley - Clarion.oga|52|196|4
c|Scott Buckley - Beautiful Oblivion.oga|f7|426|4
c|Scott Buckley - Penumbra.oga|95|450|4
c|Scott Buckley - Eyes In The Void.oga|18|264|4
c|Scott Buckley - Incredulity.oga|84|374|4
c|Scott Buckley - Song Of The Forge.oga|f6|206|4
c|Scott Buckley - Elementary.ogg|e0|137|4
c|Scott Buckley - Signal to Noise.oga|27|353|4
c|Scott Buckley - The Things That Bind Us Here (Monomyth 3).oga|c0|266|4
c|Scott Buckley - Undertow.oga|33|250|4
c|Scott Buckley - Machina.oga|9c|291|4
c|Scott Buckley - Catalyst.oga|c9|278|4
c|Scott Buckley - Luminance.oga|9a|293|4
c|Scott Buckley - Midsommar.oga|d7|234|4
c|Scott Buckley - Beyond These Walls.oga|4f|417|4
c|Scott Buckley - Precipice.oga|32|119|4
c|Scott Buckley - Solecism.oga|0f|232|4
c|Scott Buckley - The Miracle Of Flight.oga|af|212|4
c|Scott Buckley - Wanderlust.oga|cc|168|4
e|Scott Buckley - Hymn.mp3|c2|121|4
e|Heartbreaking (ISRC USUAN1100208).mp3|db|96|3
e|Scott Buckley - Solace.oga|89|356|4
e|Evilreturns-myuu.mp3|0d|170|3|Evil Returns|Myuu
e|Dreamer (ISRC USUAN1600043).mp3|d5|204|3
e|Scott Buckley – The Long Dark (Ambient Neoclassical Piano).ogg|95|440|3
e|Bittersweet (ISRC USUAN1700004).mp3|95|202|3
e|Memory - A Slow Ambient Subtle Melancholic Track - by Oleg Mazur.ogg|8e|229|3|Memory|Oleg Mazur
e|Sascha Ende - Childhood (cc-by) (filmmusic).mp3|83|186|4
e|Despair and Triumph (ISRC USUAN1400012).mp3|5a|286|3
e|Scott Buckley - Snowfall.oga|54|248|4
e|Yakov Golman - 02 - Joy.ogg|bb|133|4
e|Dreams Become Real (ISRC USUAN1500027).mp3|cd|410|3
e|Scott Buckley - Sleep.oga|f8|184|4
e|Moonlightmenschen-myuu.mp3|5a|305|3|Moonlight Menschen|Myuu
e|Lost Frontier (ISRC USUAN1300039).mp3|df|265|3
e|Scott Buckley - Affirmations.oga|b7|302|4
e|MusicLFiles - Painful Path to the Light.ogg|de|177|4
e|At Rest (ISRC USUAN1100748).mp3|21|207|3
e|Scott Buckley - Ephemera.oga|7d|338|4
e|Spiritual Ambient by MusicLFiles.ogg|e8|149|4
e|Evening Fall (Harp) (ISRC USUAN1100236).mp3|e2|145|3
e|Scott Buckley - Reverie.oga|6a|224|4
e|Warm Sunset by MusicLFiles.ogg|45|224|4
e|Evening Fall (Piano) (ISRC USUAN1100235).mp3|fd|165|3
e|Scott Buckley - There Is A Place.oga|c8|326|4
e|Alex-Productions - Deep (Dark Ambient Background music).oga|3e|269|3
e|Reaching Out (ISRC USUAN1100099).mp3|fc|61|3
e|Scott Buckley - Petrichor.oga|83|271|4
e|Oleg Mazur - Fantastic Atmosphere (Ambient Deep House Background Music).opus|12|471|3
e|Sad Trio (ISRC USUAN1100089).mp3|cb|252|3
e|Scott Buckley - The Long Way Home.oga|f7|173|4
e|Yakov Golman - 01 - Dance.ogg|d1|162|4
e|Touching Moments Four - Melody (ISRC USUAN1100040).mp3|04|109|3
e|Scott Buckley - Celestial.oga|2f|337|4
e|Yakov Golman - 03 - Freedom.ogg|77|149|4
e|Immersed (ISRC USUAN1600010).mp3|10|249|3
e|Scott Buckley - This Too Shall Pass.oga|16|447|4
e|Meydän - The Beauty of Maths.ogg|9a|235|4
e|Water Lily (ISRC USUAN1400035).mp3|b3|144|3
e|Scott Buckley - In Dreams.oga|35|249|4
e|Bbatv - 09 - comfort in uncertainty.ogg|0f|231|4|comfort in uncertainty|bbatv
e|Enchanted Valley (ISRC USUAN1200093).mp3|84|190|3
e|Scott Buckley - Echoes Of Home.oga|be|292|4
e|Kai Engel - 09 - Walking Barefoot on Grass Bonus.ogg|ae|133|4|Walking Barefoot on Grass (Bonus)|Kai Engel
e|Easy Lemon (ISRC USUAN1200076).mp3|0c|126|3
e|Scott Buckley - Hiraeth.oga|7d|346|4
e|Greg Atkinson - 05 - Circles Instrumental.ogg|bb|252|3|Circles (Instrumental)|Greg Atkinson
e|Peaceful Desolation (ISRC USUAN1200017).mp3|5e|91|3
e|Scott Buckley - Growing Up.oga|90|115|4
e|Peter Rudenko - 14 - Night Palette Reprise.ogg|af|123|3
e|Constance (ISRC USUAN1100850).mp3|73|140|3
e|Scott Buckley - Sanctuary.oga|14|246|4
e|Fabian Measures - Bliss Peaceful Dales.ogg|10|134|4|Bliss (Peaceful Dales)|Fabian Measures
e|Virtutes Instrumenti (ISRC USUAN1100801).mp3|8a|262|3
e|Scott Buckley - I Walk With Ghosts.oga|73|484|4
e|TRG Banks - 04 - The travelling show.ogg|48|199|0
e|Relent (ISRC USUAN1100777).mp3|de|175|3
e|Scott Buckley - Amberlight.oga|bf|283|4
e|Peter Rudenko - 08 - The Fall.ogg|0a|165|3
e|Windswept (ISRC USUAN1100757).mp3|d2|208|3
e|Hyson - 02 - Here.ogg|a7|279|4
e|Peter Rudenko - 01 - If.ogg|d7|218|3
e|When The Wind Blows (ISRC USUAN1100717).mp3|84|266|3
e|Jim Rooster - 04 - Ecstasy is not The Enemy.ogg|40|209|3u
e|Little Glass Men - 02 - Kelp Grooves.ogg|d7|215|4
e|Long Road Ahead (ISRC USUAN1100588).mp3|02|147|3
e|TRG Banks - 07 - Mary Ellen.ogg|e2|221|0
e|Komiku - 05 - Village 2018.ogg|a4|68|0|Village, 2018|Komiku
e|Wounded (ISRC USUAN1100586).mp3|48|201|3
e|Meydän - 01 - Interplanetary Forest.oga|64|121|4
e|Sawsquarenoise - 05 - Rito Oculto.ogg|c5|73|4|Rito Oculto|sawsquarenoise
e|Frost Waltz (ISRC USUAN1100516).mp3|62|135|3
e|Axletree - 03 - Goodnight Esme Instrumental version.ogg|b1|172|4|Goodnight Esme (Instrumental version)|Axletree
e|Greg Atkinson - 05 - The Path that leads us home instrumental.ogg|a6|214|3|The Path that leads us home (instrumental)|Greg Atkinson
e|Hyson - 02 - Whispers.ogg|0e|235|4
e|Kevin MacLeod - Sonatina.ogg|3c|78|3
e|Hackerblinks - 04 - Eighth.ogg|3f|336|3
e|Meydän - 02 - Pure Water.oga|da|66|4
e|Komiku - 11 - Friends 2068.ogg|b3|75|0|Friends, 2068|Komiku
e|Axletree - 03 - Three Ravens.ogg|e9|138|4
ap|Infraction - The Farmer (Acoustic Folk Instrumental).opus|b5|151|3
a|Jason Shaw - SOLO ACOUSTIC GUITAR.ogg|bf|191|3u|Solo Acoustic Guitar|Jason Shaw
a|Monplaisir - 06 - Waves.ogg|10|117|0
a|Bryan Mathys - 04 - Wild Heart.ogg|c8|221|4
a|Jason Shaw - LAZY DAY.ogg|1a|134|3u|Lazy Day|Jason Shaw
a|Doctor Turtle - 01 - Always The Teasmade Never The Tease.ogg|6e|197|4|Always The Teasmade, Never The Tease|Doctor Turtle
a|Josh Woodward - 24 - Branches Instrumental Version.ogg|e0|298|3u|Branches (Instrumental Version)|Josh Woodward
a|Jason Shaw - MOUNTAIN SUN.ogg|33|153|3u|Mountain Sun|Jason Shaw
a|Doctor Turtle - 06 - Which That Is This.ogg|87|208|4|Which That Is This?|Doctor Turtle
a|Loyalty Freak Music - 02 - Hug Convoy.ogg|75|201|0
a|Jason Shaw - SIDEWALK.ogg|88|147|3u|Sidewalk|Jason Shaw
a|Doctor Turtle - 10 - Decade Of Upsets remaster.ogg|45|247|4|Decade Of Upsets (remaster)|Doctor Turtle
a|David Mumford - 04 - The Shelby Blues.ogg|fc|180|4
a|Josh Woodward - 12 - Memory Replaced Instrumental Version.ogg|5e|260|3u|Memory Replaced (Instrumental Version)|Josh Woodward
a|Doctor Turtle - 01 - Lullaby For Democracy.ogg|91|192|4
a|Jason Shaw - ONE FINE DAY.ogg|2c|103|3u|One Fine Day|Jason Shaw
a|Loyalty Freak Music - 08 - Yippee .ogg|17|130|0|Yippee !|Loyalty Freak Music
a|Bryan Mathys - 01 - Daydreaming of The South.ogg|bf|175|4
a|David Mumford - 07 - Darling Corina DEMO BONUS TRACK.ogg|b2|149|4|Darling Corina [DEMO BONUS TRACK]|David Mumford
a|Greg Atkinson - 02 - An Idiot Abroad.ogg|b6|152|3
a|Loyalty Freak Music - 01 - Go to the Picnic.ogg|0c|187|0
ae|David Mumford - 03 - Old House.ogg|7c|133|4
a|Papa B Blu - 06 - Got It Made.ogg|f8|206|4
a|Return to Normal - 11 - Waterthrush.ogg|51|240|4
a|Cellophane Sam - 01 - Every Cowboy.ogg|85|257|4
a|PC-ONE - 07 - Monachine Instrumental Acoustic.ogg|d9|260|4|Monachine (Instrumental Acoustic)|PC-ONE
a|Katy Kirby - 01 - Every Time.ogg|cc|211|4
a|Papa B Blu - 05 - Fire and Ice.ogg|7e|226|4
a|PC-ONE - 03 - Children Of The Son Instrumental Acoustic.ogg|55|260|4|Children Of The Son (Instrumental Acoustic)|PC-ONE
a|Cellophane Sam - 02 - Birds at Sea.ogg|e5|316|4
a|Papa B Blu - 02 - Collide.ogg|fd|237|4
a|PC-ONE - 03 - Children Of The Son.ogg|f0|260|4
a|Bryan Mathys - 02 - Hard Miles.ogg|b4|225|4
a|Papa B Blu - 01 - Backwards Country Song.ogg|50|215|4
a|Greg Atkinson - 07 - Ergo.ogg|ed|193|3
a|PC-ONE - 07 - Monachine.ogg|b5|260|4
a|Cellophane Sam - 04 - Run Hound.ogg|a4|240|4
a|David Mumford - 06 - The Worst Of It.ogg|67|160|4
a|Evan Schaeffer - 12 - Graze.ogg|39|218|4
a|The Midnight Sons - 01 - Equations.ogg|50|258|4
s|Sappheiros - Awake (Future Garage).opus|e1|270|s4
s|Drive by Ross Bugden.wav|a8|216|4
s|KAZUUKO - Haze (Future garage).opus|75|217|3|Haze|Kazuuko
s|Raspberrymusic - Retrowave.ogg|fc|110|4
s|Alexi Action - I Am a Robot (Dark Synthwave).ogg|17|144|3
s|NO QVLT & Duke Gray feat. Real Topeka People – Different Worlds (Drum&Bass Rock, Electric DnB Rock).opus|ad|194|3|Different Worlds|NO QVLT y Duke Gray
s|Journey To The 80s by Frank Schroeter.ogg|82|200|4
s|MokkaMusic - Infinity Spin (Deep Future Garage).ogg|4b|151|3
s|Blacklight by Ross Bugden.wav|42|270|4
s|Mezhdunami - The Shining.oga|a4|190|3
s|KAZUUKO - Saudade.opus|ed|263|3|Saudade|Kazuuko
s|Ru Frequence - Bobalikoski (Retro 80s Synthwave -- Vaporwave -- Synthpop Type Beat).opus|59|186|3
s|Phaeriss - Red Planet.ogg|3b|386|s3
s|Driving to the Night by Frank Schroeter.ogg|0d|196|4
s|Infraction - Planet Nine.opus|b3|112|3
s|Phaeriss - Travelling light.ogg|7f|229|s3
s|1984 by Frank Schroeter.ogg|20|200|4
s|DarkNexal - Cyberstories.opus|e4|288|3
s|Phaeriss - We're flying higher and higher.ogg|6d|211|s3
s|NO QVLT - Love Gash (ft. Valley Dark).opus|62|188|3
s|Sappheiros - Rain (Chillstep).opus|5a|223|s4
s|KAZUUKO - Secret (Future Garage Music).ogg|98|233|3|Secret|Kazuuko
s|Alexi Action, AleXZavesa - Ocean Dreams.opus|95|144|3
s|Sappheiros - Reminiscence (Chillstep).opus|13|278|4
s|Kazuuko - Isolation (Future Garage music).opus|32|169|3
s|Vladdy - Something In The Sky.opus|09|249|3
s|Sappheiros - Universe.opus|17|220|s4
s|KAZUUKO - Cherish (Future Garage Music).ogg|56|147|3|Cherish|Kazuuko
s|Alexi Action - Lifelike (Dark Glitch Technology Background Music).opus|c4|144|3
s|Schielke - Echoes.ogg|b4|169|3
s|Dreamstate Logic - Zero Point (space ambient, dark ambient).ogg|55|319|3
se|Kevin MacLeod - Autumn Day.ogg|59|185|3
se|Stellardrone - Comet Halley.ogg|61|222|3
sp|Timecrawler 82 - 05 - Corner of the room feat Silvia.ogg|36|316|4|Corner of the room (feat. Silvia)|Timecrawler 82
s|Evan Schaeffer - 06 - React.ogg|96|180|4
se|Stellardrone - Airglow.ogg|c7|317|3
s|Nihilore - 08 - Glimmer.ogg|04|245|3
s|Mystery Mammal - 03 - This Is What it Feels Like.ogg|25|252|4
sp|Airglow - 07 - New Touch.ogg|28|290|4
spk|Mack Aroni - 04 - My Soul.ogg|d1|166|4
j|Vibe Ace (ISRC USUAN1100360).mp3|3a|61|3
j|Night on the Docks - Sax (ISRC USUAN1100137).mp3|7c|174|3
j|George Street Shuffle (ISRC USUAN1300035).mp3|df|268|3
j|Arne Huseby - Warm Duck Shuffle.ogg|e0|148|3
j|I Knew a Guy (ISRC USUAN1100199).mp3|27|167|3
j|Airport Lounge (ISRC USUAN1100806).mp3|05|308|3
j|Bass Vibes (ISRC USUAN1100462).mp3|e0|169|3
j|Backbay Lounge (ISRC USUAN1700068).mp3|e2|267|3
j|Deuces (ISRC USUAN1700075).mp3|77|191|3
ja|Doctor Turtle - 02 - Unexpected Hoedown In Bagging Area.ogg|da|351|4
j|US Army Blues - 02 - Main Stem.ogg|81|170|0|Main Stem|U.S. Army Blues
j|Jazz Brunch (ISRC USUAN1700074).mp3|9b|323|3
j|UncleBibby - 06 - Punch It.ogg|eb|79|4
j|US Army Blues - 05 - Stardust.ogg|9d|314|0|Stardust|U.S. Army Blues
j|Lobby Time (ISRC USUAN1600054).mp3|e9|193|3
j|UncleBibby - 01 - Nobody Here But Us Charles Dickens.ogg|89|172|4|Nobody Here But Us Charles Dickens!|UncleBibby
j|US Army Blues - 08 - Kellis Number.ogg|7f|365|0|Kelli's Number|U.S. Army Blues
j|Deadly Roulette (ISRC USUAN1600033).mp3|ef|159|3
j|TRG Banks - 08 - Packed lunch.ogg|c8|211|0
j|Hep Cats (ISRC USUAN1500022).mp3|7b|251|3
j|On the Ground (ISRC USUAN1400030).mp3|82|159|3
j|Local Forecast - Slower (ISRC USUAN1300011).mp3|04|200|3
j|Covert Affair (ISRC USUAN1100795).mp3|32|194|3
j|Faster Does It (ISRC USUAN1100794).mp3|65|182|3
j|Private Eye (ISRC USUAN1100767).mp3|c3|76|3
j|Aces High (ISRC USUAN1100763).mp3|d2|193|3
j|Dispersion Relation (ISRC USUAN1100258).mp3|88|244|3
j|Night on the Docks - Piano (ISRC USUAN1100135).mp3|d7|174|3
j|Off to Osaka (ISRC USUAN1100128).mp3|02|110|3
j|Opportunity Walks (ISRC USUAN1100123).mp3|b7|162|3
q|Vivaldi - Four Seasons 2 Summer mvt 3 Presto - John Harrison violin.oga|fa|159|s4|Verano (Tormenta)|Vivaldi · John Harrison
q|Clair de lune (Claude Debussy) Suite bergamasque.ogg|be|304|p|Claro de luna|Debussy
q|Vivaldi - Four Seasons 4 Winter mvt 1 Allegro non molto - John Harrison violin.oga|2a|209|s4|Invierno|Vivaldi · John Harrison
q|Chopin - Nocturne No. 2 in E-flat major, Op. 9 No. 2 (Frank Levy).flac|89|271|p|Nocturno n.º 2|Chopin · Frank Lévy
q|Hall of the Mountain King (ISRC USUAN1200072).mp3|84|153|3
q|Canon in D Major (ISRC USUAN1100301).mp3|c6|265|3
q|Vivaldi - Four Seasons 1 Spring mvt 1 Allegro - John Harrison violin.oga|ff|215|s4|Primavera|Vivaldi · John Harrison
q|Gymnopedie No. 1 (ISRC USUAN1100787).mp3|2a|187|3
q|Audionautix-com-ccby-furelise.mp3|3e|133|3|Para Elisa|Beethoven · Jason Shaw
q|Grieg - Peer Gynt Suite No. 1, Op. 46 - I. Morning Mood (Musopen Symphony).flac|c2|229|p|La mañana (Peer Gynt)|Grieg · Musopen
q|Beethoven - Moonlight Sonata Op-27 No-2 Mvt-1. (Piano Performance by eldüendesüarez)wav.wav|01|306|s4|Claro de luna (1.er mov.)|Beethoven
q|Danse Macabre (ISRC USUAN1100546).mp3|2a|406|3
q|Johann Sebastian Bach - Aria de la Suite n°3 (Air On The G-String) - Arr for alto saxophone and piano - David Hernando Vitores.ogg|d9|275|s4|Aria para la cuerda de sol (saxo)|Bach · David Hernando Vitores
q|USAFB Czardas.ogg|27|202|p|Czardas|Monti · US Air Force Band
qe|Prelude in C (BWV 846) (ISRC USUAN1100689).mp3|ac|179|3
q|Brendan Kinsella - 03 - Bach - Aria Variata BVW 989 - Variation No 3.ogg|4e|141|0|Aria Variata n.º 3|Brendan Kinsella
q|Meditation from Thais - Bomsori Kim.opus|ff|286|3|Meditación de Thaïs|Massenet · Bomsori Kim
q|March of the Spoons (ISRC USUAN1700008).mp3|3f|186|3
q|Tchaikovsky - Nutcracker Suite - Russian Dance - Philip Milman - Lud and Schlatts Musical Emporium.wav|7a|74|3|Danza rusa (El cascanueces)|Chaikovski
q|PMM-Delibes-Flower-Duet-MASTER V1.ogg|7c|88|3|Dúo de las flores|Delibes
qx|Dance of the Sugar Plum Fairy (ISRC USUAN1100625).mp3|d1|120|3
q|Ride of the Valkyries.ogg|91|140|3|La cabalgata de las valquirias|Wagner
q|Bach - Cello Suite no. 1 in G major, BWV 1007 - I. Prélude, Lud and Schlatts Musical Emporium.ogg|b8|139|3|Suite n.º 1 para violonchelo|Bach
q|Divertimento K131 (ISRC USUAN1100533).mp3|26|122|3
q|Richard Strauss - Also Sprach Zarathustra - Phillip Milman - Lud and Schlatts Musical Emporium.wav|32|108|3|Así habló Zaratustra|Richard Strauss
q|USMC Band - Radetzky March.mp3|ef|153|p|Marcha Radetzky|Strauss · US Marine Band
q|Trio for Piano Violin and Viola (ISRC USUAN1100460).mp3|6e|85|3
q|Johann Strauss II - Thunder and Lightning Polka Op.324.ogg|d6|190|p|Truenos y relámpagos|Strauss
q|Ludwig van Beethoven - Symphonie 5 c-moll - 1. Allegro con brio.ogg|5b|436|p|Sinfonía n.º 5|Beethoven
q|Air Prelude (ISRC USUAN1100337).mp3|59|341|3
q|Franz Liszt - Liebestraum, Ab Major.ogg|02|283|s2|Sueño de amor|Liszt
q|Muriel-Nguyen-Xuan-Chopin-valse-opus64-1.ogg|c4|120|s4|Vals del minuto|Chopin · Muriel Nguyen Xuan
q|Comfortable Mystery (ISRC USUAN1100287).mp3|30|236|3
q|Mozart - Eine kleine Nachtmusik - 1. Allegro.ogg|24|355|s2|Pequeña serenata nocturna|Mozart
q|11 - Vivaldi Winter mvt 2 Largo - John Harrison violin.ogg|b1|132|s4|Invierno (Largo)|Vivaldi · John Harrison
q|Jesu, Joy of Man's Desiring (ISRC USUAN1100189).mp3|51|193|3
q|Paganini Caprice-24.ogg|17|311|p|Capricho n.º 24|Paganini
q|Muriel-Nguyen-Xuan-Beethovens-Moonlight-Sonata-mvt-3.oga|3d|343|s3|Claro de luna (3.er mov.)|Beethoven · Muriel Nguyen Xuan
q|Habanera (ISRC USUAN1100656).mp3|e8|248|3
q|Tchaikovsky Swan Lake Op.20 No.10. Scène.ogg|1f|150|p|El lago de los cisnes|Chaikovski
q|Mozart, Requiem in D minor, 'Lacrimosa' – piano arrangement.ogg|b0|194|s4|Lacrimosa (piano)|Mozart
q|Flight of the Bumblebee - Concert Band - United States Air Force Band of the Rockies.mp3|75|84|p|El vuelo del moscardón|Rimski-Kórsakov
x|Jingle Bells (ISRC USUAN1100187).mp3|4d|102|3
x|We Wish you a Merry Christmas (ISRC USUAN1100369).mp3|a6|138|4
x|Sauniks - Carol Of The Bells.ogg|09|230|3
x|Happy Christmas Inspiring by WinnieTheMoog on Filmmusic.io.mp3|38|91|4|Happy Christmas Inspiring|WinnieTheMoog
x|Deck the Halls B (ISRC USUAN1100368).mp3|64|265|3
x|NEFFEX - This Is Not A Christmas Song (Copyright Free).ogg|47|183|3
x|Silent Night (ISRC USUAN1100075).mp3|0f|131|3
x|Shchedryk (Carol of the Bells) - Instrumental.ogg|bd|94|p|Carol of the Bells (instrumental)|Leontovych
x|Kevin MacLeod - Holiday Weasel (cc-by) (filmmusic).mp3|ce|76|2
x|Christmas Rap (ISRC USUAN1500080).mp3|c4|187|3
x|Epic Christmas Trailer 6 by Sascha Ende.mp3|00|131|4
x|Claus Appel - Sleighride (cc-by) (filmmusic).mp3|06|115|4
x|Sugar Plum Dark Mix (ISRC USUAN1100623).mp3|a8|125|3
x|2 days left until Christmas by Sascha Ende.mp3|33|124|4
x|Up on a Housetop (ISRC USUAN1100365).mp3|35|68|3
x|Angels We Have Heard on High (ISRC USUAN1100329).mp3|2f|146|3
x|Deck the Halls A (ISRC USUAN1100263).mp3|a6|248|3
x|It Came Upon a Midnight Clear (ISRC USUAN1100191).mp3|1d|266|3
x|Jingle Bells (Calm) (ISRC USUAN1100188).mp3|8a|142|3
x|Parting of the Ways - Part 2 (ISRC USUAN1100118).mp3|18|398|3
x|What Child is This (ISRC USUAN1100012).mp3|48|140|3
x|Kevin MacLeod - Snow Drop.ogg|3a|278|3`;
