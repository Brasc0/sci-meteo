{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=(a,b)=>Math.max(0,Math.min(100,b?a/b*100:0))+'%';
const GR={1:'debole',2:'moderato',3:'marcato',4:'forte',5:'molto forte'};
const NOMI={om:'Open-Meteo',ec:'ECMWF',ch:'MeteoSwiss',yr:'Yr',cf:'Regione VdA'};
// Numeri con una decimale e virgola: così il totale del giorno si verifica sommando le fasce.
const dec=v=>v==null?'n.d.':(v===0?'0':v.toFixed(1).replace('.',','));
const oggiIso=()=>new Date().toLocaleDateString('sv',{timeZone:'Europe/Rome'});
const ora=iso=>new Date(iso).toLocaleTimeString('it',{timeZone:'Europe/Rome',hour:'numeric',minute:'2-digit'});
const giornoIso=iso=>new Date(iso).toLocaleDateString('sv',{timeZone:'Europe/Rome'});
// Dato impianti non di oggi (ora italiana, calcolato quando si apre la pagina): non va letto come una chiusura.
// Se la fonte non dà l'ora del dato si può dire solo quando la pagina l'ha letto, non di quando è il dato.
const attesa=(datoIso,lettoIso)=>{
  const iso=datoIso||lettoIso;if(!iso||giornoIso(iso)>=oggiIso())return '';
  const ieri=new Date(Date.parse(oggiIso())-864e5).toISOString().slice(0,10);
  const g=giornoIso(iso),[,m,gg]=g.split('-');
  return `${datoIso?'Dato':'Letto'} ${g===ieri?'di ieri':(datoIso?'del ':'il ')+gg+'/'+m}, in attesa di aggiornamento`.replace('Letto di ieri','Letto ieri');
};
// Ora del dato impianti: separa l'ora del dato (se la fonte la dà) dall'ora in cui la pagina l'ha letto.
const oraImpianti=(i)=>{
  if(!i)return '';
  const letto=i.lettoIso?`letto alle ${ora(i.lettoIso)}${giornoIso(i.lettoIso)!==oggiIso()?' di '+esc(i.letto.split(',')[0]):''}`:'letto il '+esc(i.letto||'n.d.');
  if(!i.aggiornatoFonteIso)return `<b>Ora del dato non indicata dalla fonte</b> · ${letto}`;
  const t=new Date(i.aggiornatoFonteIso),rif=i.lettoIso?new Date(i.lettoIso):new Date();
  const diOggi=giornoIso(i.aggiornatoFonteIso)===oggiIso();
  // Skilife può cambiare i numeri senza spostare la sua ora (visto a Pila il 22/12): conta anche l'ora di lettura
  return (diOggi&&rif-t>2*3600e3?`<b>${letto.charAt(0).toUpperCase()+letto.slice(1)}</b> · ora indicata dalla fonte: ${ora(i.aggiornatoFonteIso)}, i numeri possono essere più recenti`
    :`<b>Dato ${diOggi?'delle '+ora(i.aggiornatoFonteIso):'del '+esc(i.aggiornatoFonte)}</b> · ${letto}`);
};
// Icone meteo disegnate qui (SVG originali, nessuna immagine esterna), dal codice WMO della fascia.
const CIELO={0:'Sereno',1:'Poco nuvoloso',2:'Parzialmente nuvoloso',3:'Coperto',45:'Nebbia',48:'Nebbia con brina',51:'Pioviggine debole',53:'Pioviggine',55:'Pioviggine intensa',56:'Pioviggine gelata',57:'Pioviggine gelata',61:'Pioggia debole',63:'Pioggia',65:'Pioggia forte',66:'Pioggia mista a neve o gelata',67:'Pioggia mista a neve o gelata',71:'Neve debole',73:'Neve moderata',75:'Neve forte',77:'Granelli di neve',80:'Rovesci deboli',81:'Rovesci',82:'Rovesci forti',85:'Rovesci di neve deboli',86:'Rovesci di neve forti',95:'Temporale',96:'Temporale con grandine',99:'Temporale con grandine'};
const IC={
  sole:(x,y,r)=>`<g stroke="#FFC940" stroke-width="2" stroke-linecap="round">${[0,45,90,135,180,225,270,315].map(a=>{const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);return `<line x1="${(x+c*(r+2.5)).toFixed(1)}" y1="${(y+s*(r+2.5)).toFixed(1)}" x2="${(x+c*(r+5)).toFixed(1)}" y2="${(y+s*(r+5)).toFixed(1)}"/>`}).join('')}</g><circle cx="${x}" cy="${y}" r="${r}" fill="#FFC940"/>`,
  luna:(x,y,r)=>`<path d="M${x+r*.3} ${y-r}a${r} ${r} 0 1 0 ${r*.7} ${r*1.55}a${r*.8} ${r*.8} 0 0 1-${r*.7}-${r*1.55}z" fill="#E9E3C4"/>`,
  nuvola:(dy=0,col='#D3D3DE')=>`<path transform="translate(0 ${dy})" d="M9.5 25h14a5 5 0 0 0 .6-10 7.2 7.2 0 0 0-13.8-1.7A5.9 5.9 0 0 0 9.5 25z" fill="${col}"/>`,
  gocce:n=>`<g stroke="#5AA0FF" stroke-width="2" stroke-linecap="round">${[11,16,21].slice(0,n).map(x=>`<line x1="${x}" y1="24" x2="${x-1.5}" y2="29"/>`).join('')}</g>`,
  fiocchi:n=>`<g fill="#FFFFFF">${[11,16,21].slice(0,n).map((x,i)=>`<circle cx="${x}" cy="${i%2?28:25.5}" r="2.2"/>`).join('')}</g>`,
};
const icona=(c,notte)=>{
  if(c==null)return '';
  const astro=(x,y,r)=>notte?IC.luna(x,y,r):IC.sole(x,y,r);let g;
  if(c===0)g=astro(16,16,notte?9:7);
  else if(c===1)g=astro(13,13,notte?7:5.5)+`<g transform="translate(6 7) scale(.65)">${IC.nuvola()}</g>`;
  else if(c===2)g=astro(12,11,notte?6.5:5)+IC.nuvola(1);
  else if(c===3)g=IC.nuvola(-2);
  else if(c===45||c===48)g=IC.nuvola(-5,'#A9A9B6')+'<g stroke="#C9C9D4" stroke-width="2" stroke-linecap="round"><line x1="6" y1="24" x2="26" y2="24"/><line x1="9" y1="28" x2="23" y2="28"/></g>';
  else if(c>=95)g=IC.nuvola(-5,'#9C9CAB')+'<path d="M17 19l-4 6h3l-2 6 6-8h-3l2-4z" fill="#FFC940"/>';
  else if(c===66||c===67)g=IC.nuvola(-5)+IC.gocce(1)+'<circle cx="21" cy="26.5" r="2.2" fill="#fff"/>';
  else if(c>=71&&c<=77||c===85||c===86)g=IC.nuvola(-5)+IC.fiocchi(c===71||c===85?2:3);
  else if(c>=51)g=IC.nuvola(-5)+IC.gocce(c===51||c===61||c===80?2:3);
  else return '';
  const t=esc(CIELO[c]||'');
  return `<svg class="ic" viewBox="0 0 32 32" role="img" aria-label="${t}"><title>${t}</title>${g}</svg>`;
};
const nonCaricato=()=>{for(const id of ['days','val','avvisi'])if($(id))$(id).innerHTML='<div class="day mute">Dati non caricati.</div>';};
fetch('data.json?'+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(d=>{
  const soloImp=d.aggiornatoCompleto&&d.aggiornatoCompleto!==d.aggiornato;
  $('upd').textContent=(soloImp?'Impianti aggiornati '+d.aggiornato+' · meteo e valanghe '+d.aggiornatoCompleto:'Pagina aggiornata '+d.aggiornato)+' · prossimo previsto: '+d.prossimo+', spesso con 30-60 minuti di ritardo';
  $('sint').textContent=d.sintesi;
  const i=d.impianti;
  if(i){
    $('imp').innerHTML=esc(i.aperti)+'<small> su '+esc(i.totale)+'</small>';
    $('impbar').style.width=pct(i.aperti,i.totale);
    const att=attesa(i.aggiornatoFonteIso,i.lettoIso);
    for(const id of ['imp','impbar','piste','pistebar','tele'])if($(id))$(id).classList.toggle('ieri',!!att);
    $('impnota').innerHTML=(att?`<span class="attesa">${att}</span>`:'')+'Fonte '+esc(i.fonte||'Skilife')+': '+oraImpianti(i)
      +(i.serale?`<br>Numeri della giornata: alle ${ora(i.serale.oraIso)} ${esc(i.fonte)} segna la chiusura serale (${esc(i.serale.aperti)} su ${esc(i.totale)}).`:'');
    // aperte null: la fonte non pubblica lo stato delle singole piste, al massimo una percentuale (Livigno)
    const pisteNote=i.piste.aperte!=null,perc=i.piste.percento;
    $('piste').textContent=pisteNote?i.piste.aperte+' su '+i.piste.totale:perc!=null?perc+'%'+(i.piste.totale?' di '+i.piste.totale:''):'Non indicate da '+(i.fonte||'la fonte');
    $('pistebar').style.width=pisteNote?pct(i.piste.aperte,i.piste.totale):pct(perc||0,100);
    $('suolo').textContent=i.neveSuoloTesto||(i.neveSuoloCm!=null?i.neveSuoloCm+' cm':'Non indicata da '+(i.fonte||'la fonte'));
    if($('tele'))$('tele').textContent=i.telecabinaAperta===true?'Aperta':i.telecabinaAperta===false?'Chiusa':'Non indicata';
    $('ap').innerHTML=i.listaAperti.map(c=>`<li>${esc(c)}</li>`).join('')||'<li>Nessuno</li>';
    $('ch').innerHTML=i.listaChiusi.map(c=>`<li>${esc(c)}</li>`).join('')||'<li>Nessuno</li>';
    $('pc').textContent=pisteNote?i.pisteChiuse.join(', ')||'Nessuna':'La fonte non dice quali';
    if($('srcImp'))$('srcImp').innerHTML=(i.aggiornatoFonte?'Dato del '+esc(i.aggiornatoFonte):'Ora del dato non indicata dalla fonte')+'; letto il '+esc(i.letto||'n.d.');
  }else if($('imp')){$('imp').textContent='n.d.';$('impnota').textContent='Dato impianti non disponibile.';}
  if($('iErr'))$('iErr').textContent=[i?attesa(i.aggiornatoFonteIso,i.lettoIso):'',d.impiantiErrore].filter(Boolean).join('. ');
  const oggi=oggiIso();
  // Prima delle 6 la notte in corso sta nella riga del giorno prima (giornate dalle 6 alle 6).
  const primaDelle6=+new Date().toLocaleTimeString('sv',{timeZone:'Europe/Rome',hour:'2-digit'}).slice(0,2)<6;
  const daData=primaDelle6?new Date(Date.parse(oggi)-864e5).toISOString().slice(0,10):oggi;
  const notteOra=x=>!!x.data&&x.data<oggi;
  const giorniDi=lista=>(lista||[]).filter(x=>!x.data||x.data>=daData);
  const GG={Lunedì:'Lun',Martedì:'Mar',Mercoledì:'Mer',Giovedì:'Gio',Venerdì:'Ven',Sabato:'Sab',Domenica:'Dom'};
  const corto=g=>g.replace(/^\S+/,w=>GG[w]||w);
  // Una cella per fascia: cm di neve, sotto la probabilità (o la pioggia); passata e mancante senza numeri.
  const cella=(f,src)=>{
    if(f.stato==='passata')return '<div class="off"><span class="p">passata</span></div>';
    if(f.stato==='mancante')return '<div class="off">n.d.</div>';
    const n=f.neveCm||0,r=f.pioggiaMm||0;
    const sotto=(r>0?`<span class="r">+${dec(r)} mm</span>`:'')+(src==='yr'?'':`<span class="p">${f.probabilita!=null?esc(f.probabilita)+'%':'n.d.'}</span>`);
    const nota=f.stato==='parziale'?`<span class="tag">dalle ${esc(f.dalle)}</span>`:f.stato==='incompleta'?`<span class="tag">${esc(f.oreConDati)} ore su ${esc(f.oreAttese)}</span>`:'';
    return `<div class="${n>=0.5||r>=0.5?'w':''}">${nota}${icona(f.codice,f.nome==='Notte')}<span class="v">${f.neveTracce?'tr.':dec(n)}</span>${sotto}</div>`};
  const zeroTxt=(x,src)=>x.zero?`zero ${esc(x.zero.replace('-','–'))}`:'zero n.d.'+(src==='ec'||src==='yr'?' (non fornito)':'');
  const raffTxt=(x,src)=>x.raffiche!=null?'raffiche '+esc(x.raffiche)+' km/h':src==='yr'?'':'raffiche n.d.';
  const modello=(lista,src)=>{
    const g=giorniDi(lista);
    if(!g.length)return '<div class="mute">Nessun giorno disponibile.</div>';
    const righe=g.map(x=>{const f=Array.isArray(x.fasce)?x.fasce:[];const c=x.tendenza?' tend':'';
      return `<div class="gd${c}">${esc(corto(x.giorno))}${notteOra(x)?'<span class="tag">notte in corso</span>':x.oggiDaAdesso?'<span class="tag">da adesso</span>':''}${x.tendenza?'<span class="tag">tendenza</span>':''}</div>`
      +f.map(y=>cella(y,src).replace('<div class="','<div class="'+c.trim()+' ')).join('')
      +`<div class="tot${c}"><span class="v">${x.neveTracce?'tr.':dec(x.neveCm)}</span>${x.pioggiaMm>0?`<span class="r">+${dec(x.pioggiaMm)} mm</span>`:''}</div>`
      +`<div class="${c.trim()}"><span class="v">${x.min??'n.d.'}/${x.max??'n.d.'}</span></div>`
      +`<div class="info">${[zeroTxt(x,src),raffTxt(x,src),esc(x.neve.replace(/^Neve soprattutto: [^.]*\. /,'').replace('Fenomeno più intenso: ',''))].filter(Boolean).join(' · ')}</div>`}).join('');
    return `<p class="leg7">Neve in cm per fascia (mattina 6-12, pomeriggio 12-18, notte 18-6)${src==='yr'?'':' e, sotto, probabilità di precipitazione'}. Tot. = somma delle fasce, dalle 6 alle 6. Temperature minima/massima in °C.</p>
    <div class="g7"><div class="gd hd">Giorno</div><div class="hd">Matt.</div><div class="hd">Pom.</div><div class="hd">Notte</div><div class="hd">Tot. cm</div><div class="hd">°C</div>${righe}</div>`};
  const box=(t,v)=>v?`<div><span class="mute">${t}</span><b>${esc(v)}</b></div>`:'';
  const mm=(o,nota)=>o?`${o.min}° / ${o.max}°${nota?' *':''}`:'';
  const cfHtml=c=>{
    if(!c)return '<div class="day mute">Bollettino non disponibile.</div>';
    const g=(c.giorni||[]).filter(x=>x.data>=oggi);
    let h=c.situazione?`<div class="day"><h3>Situazione generale</h3><p>${esc(c.situazione)}</p></div>`:'';
    h+=g.map(x=>`<div class="day"><div class="dh"><h3>${esc(x.giorno)}</h3>${x.segnalazioni?`<span class="inc">${esc(x.segnalazioni)}</span>`:''}</div>
    <p>${esc(x.previsione)}</p>
    <div class="cfg">${box('Zero termico',x.zeroTermico)}${box('Temp. a 1.500 m',x.temp1500)}${box('Temp. a 3.000 m',x.temp3000)}${box('Cogne min/max',mm(x.cogne,x.data===oggi))}</div>
    ${x.temperature?`<p class="mute">Temperature: ${esc(x.temperature)}</p>`:''}${x.venti?`<p class="mute">Venti: ${esc(x.venti)}</p>`:''}
    ${x.data===oggi&&x.cogne?'<p class="mute">* La minima di oggi è quella osservata alle 8.</p>':''}</div>`).join('');
    if(c.tendenza)h+=`<div class="day tend"><div class="dh"><h3>Tendenza ${esc((c.tendenza.giorni||[]).join(', '))}</h3><span class="inc">tendenza</span></div><p>${esc(c.tendenza.testo)}</p></div>`;
    return h};
  const imp=d.impianto||{};
  const quota=String(imp.quota||1800).replace(/\B(?=(\d{3})+(?!\d))/g,'.')+'\u00a0m';
  const punto=imp.puntoMeteo?` Punto della previsione: ${imp.puntoMeteo}.`:'';
  const fasceTxt='Fasce: mattina 6-12, pomeriggio 12-18, notte dalle 18 alle 6 del giorno dopo. Il totale del giorno è la somma delle tre fasce (stessa finestra 6-6, valori arrotondati a 0,1). Per oggi si contano solo le ore dall\'aggiornamento in poi: le fasce già passate sono segnate. "Prob. prec." = la probabilità più alta, tra le ore della fascia, che in un\'ora cadano più di 0,1 mm di precipitazione (neve o pioggia), calcolata da Open-Meteo con previsioni d\'insieme: non dice quanta ne cade, quindi può essere alta anche con 0 cm. Dal quinto giorno è una tendenza, meno affidabile.';
  const fonti={
    om:{lista:d.meteo,err:d.meteoErrore,info:`Previsione a ${quota} di Open-Meteo, che sceglie in automatico i modelli migliori per la zona; dato del ${d.meteoOra||'n.d.'}.${punto} ${fasceTxt}`},
    ec:{lista:d.meteoEcmwf,err:d.meteoEcmwfErrore,info:`Previsione a ${quota} del modello europeo ECMWF IFS (9 km), letto tramite Open-Meteo; dato del ${d.meteoEcmwfOra||'n.d.'}. Non dà lo zero termico.${punto} ${fasceTxt}`},
    ch:{lista:d.meteoCh2,err:d.meteoCh2Errore,info:`Previsione a ${quota} del modello svizzero MeteoSwiss ICON-CH2 (2 km, pensato per le Alpi), letto tramite Open-Meteo; dato del ${d.meteoCh2Ora||'n.d.'}. Arriva a circa 5 giorni.${punto} ${fasceTxt}`},
    yr:{lista:d.meteoYr,err:d.meteoYrErrore,info:`Previsione a ${quota} di MET Norway (quella dell'app Yr); dato del ${d.meteoYrOra||'n.d.'}.${punto} Yr dà i mm di precipitazione ma non i cm di neve: sono stimati come 0,7 cm per mm (lo stesso rapporto di Open-Meteo) quando il simbolo è neve o la temperatura è sotto +0,5°, quindi sono indicativi. Non dà probabilità, zero termico e raffiche. Dopo circa 2 giorni i dati sono a blocchi di 6 ore divisi in parti uguali sulle ore, quindi le fasce sono approssimate. Fasce: mattina 6-12, pomeriggio 12-18, notte dalle 18 alle 6. Il totale del giorno è la somma delle tre fasce. Per oggi contano solo le ore dall'aggiornamento in poi.`},
    cf:{err:d.cfvdaErrore,info:`Bollettino scritto dai previsori del Centro Funzionale della Regione Valle d'Aosta, per tutta la regione (non solo questo comprensorio). Emesso ${d.cfvda&&d.cfvda.emesso?d.cfvda.emesso.toLowerCase():'n.d.'}; letto dalla pagina il ${d.cfvdaOra||'n.d.'}. Non dà cm di neve.`}};
  // Riepilogo neve della fonte scelta: stessa finestra delle schede sotto.
  const sintMeteo=k=>{
    if(k==='cf')return 'Neve prevista: il bollettino della Regione VdA è un testo e non dà quantità; vedi sotto.';
    const tutti=giorniDi(fonti[k].lista),g=tutti.slice(0,tutti[0]&&notteOra(tutti[0])?4:3);
    if(!g.length)return `Neve prevista secondo ${NOMI[k]}: n.d.`;
    return `Neve prevista secondo ${NOMI[k]} (${quota}): `+g.map(x=>`${notteOra(x)?'notte in corso':x.oggiDaAdesso?'oggi da adesso':x.giorno.toLowerCase()} ${x.neveTracce?'tracce':dec(x.neveCm)+' cm'}`).join(', ')+' (giorni dalle 6 alle 6).';
  };
  const ha=k=>!!document.querySelector(`.tabs button[data-src="${k}"]`);
  let avvisi=null,kAtt='om';
  const mostra=(k,salva=true)=>{if(!fonti[k]||!ha(k))k='om';const f=fonti[k];kAtt=k;if(avvisi)$('avvisi').innerHTML=avvisi(k);
    document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.src===k)));
    $('attiva').textContent='Scheda attiva: '+NOMI[k];
    $('sintM').textContent=sintMeteo(k);
    $('mInfo').textContent=f.info;$('mErr').textContent=f.err||'';$('days').innerHTML=k==='cf'?cfHtml(d.cfvda):modello(f.lista,k);
    if(salva)try{localStorage.setItem('fonteMeteo',k)}catch(e){}};
  document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',()=>mostra(b.dataset.src)));
  let k0='om';try{k0=localStorage.getItem('fonteMeteo')||'om'}catch(e){}
  // Se la fonte scelta non ha ancora dati apre la prima scheda che ne ha, senza cambiare la scelta salvata
  const pieno=k=>!!fonti[k]&&ha(k)&&(k==='cf'?!!d.cfvda:giorniDi(fonti[k].lista).length>0);
  if(!ha(k0))k0='om';
  if(!pieno(k0))k0=['om','ec','ch','yr','cf'].find(pieno)||k0;
  mostra(k0,false);
  if(d.cfvda&&d.cfvda.emesso&&$('srcCf'))$('srcCf').textContent='Emesso '+d.cfvda.emesso.toLowerCase();
  $('zone').textContent=(d.zoneValanghe||[]).join(', ');
  if($('zNota'))$('zNota').textContent=d.zoneValangheNota||'';
  $('vErr').textContent=d.valangheErrore||'';
  const v=d.valanghe||[];
  const vf=v.filter(x=>x.data>=oggi);
  $('val').innerHTML=vf.map(x=>`<div class="vg${x.max>=4?' alto':''}"><b>${esc(x.max)}</b><span class="n">${esc(GR[x.max]||'')}</span> <span class="mute">${esc(corto(x.giorno))}</span></div>`).join('')||'<div class="mute">Nessun bollettino per oggi o i prossimi giorni.</div>';
  $('valDet').innerHTML=vf.map(x=>`<div class="day"><b>${esc(x.giorno)}: ${esc(x.max)} ${esc(GR[x.max]||'')}</b><p>${esc(x.dettaglio)}</p>
    <p class="mute">Pubblicato ${esc(x.pubblicato)} · ${x.validoFino?'valido fino a '+esc(x.validoFino):'periodo di validità non indicato dalla fonte'}</p></div>`).join('');
  if($('srcVal'))$('srcVal').textContent=v.length?'Ultimo bollettino pubblicato '+v[v.length-1].pubblicato:'';
  // Avvisi sulla freschezza: solo cosa è vecchio, incompleto o stimato.
  avvisi=k=>{const a=[],f=fonti[k],g=giorniDi(f.lista);
    const letta=k==='cf'||{om:d.meteoOra,ec:d.meteoEcmwfOra,ch:d.meteoCh2Ora,yr:d.meteoYrOra}[k];
    if(letta)a.push(`${NOMI[k]}: ${k==='cf'?'bollettino emesso '+esc(d.cfvda&&d.cfvda.emesso?d.cfvda.emesso.toLowerCase():'n.d.'):'previsione letta il '+esc({om:d.meteoOra,ec:d.meteoEcmwfOra,ch:d.meteoCh2Ora,yr:d.meteoYrOra}[k]||'n.d.')}.`);
    if(f.err)a.push(NOMI[k]+': '+esc(f.err.charAt(0).toLowerCase()+f.err.slice(1))+'.');
    if(g[0]&&notteOra(g[0]))a.push('La prima riga è la notte in corso, fino alle 6 di oggi.');
    else if(g[0]&&g[0].oggiDaAdesso)a.push(`Oggi conta solo ${esc(g[0].finestra)}.`);
    const inc=g.filter(x=>(x.fasce||[]).some(y=>y.stato==='incompleta'||y.stato==='mancante'));
    if(inc.length)a.push(`Dati incompleti per ${inc.map(x=>esc(corto(x.giorno))).join(', ')}: la fonte non arriva a coprire tutte le ore.`);
    const t=g.find(x=>x.tendenza);if(t)a.push(`Da ${esc(corto(t.giorno))} in poi è una tendenza, meno affidabile.`);
    if(k==='yr')a.push('Yr: cm di neve stimati dai mm di precipitazione.');
    if(k!=='cf'&&g.length&&g.length<7)a.push(`${NOMI[k]} arriva solo a ${g.length} giorni.`);
    if(i){const att=attesa(i.aggiornatoFonteIso,i.lettoIso);if(att)a.push(`Impianti (${esc(i.fonte)}): ${att.charAt(0).toLowerCase()+att.slice(1)}.`);
      if(!i.aggiornatoFonteIso)a.push(`Impianti (${esc(i.fonte)}): la fonte non indica l'ora del dato.`);
      else if(!att&&i.lettoIso&&new Date(i.lettoIso)-new Date(i.aggiornatoFonteIso)>2*3600e3)a.push(`Impianti (${esc(i.fonte)}): la fonte indica ${esc(i.aggiornatoFonte)}, ma i numeri possono cambiare senza che cambi l'ora; letto ${esc(i.letto)}.`);}
    if(d.impiantiErrore)a.push('Impianti: '+esc(d.impiantiErrore.charAt(0).toLowerCase()+d.impiantiErrore.slice(1))+'.');
    if(d.valangheErrore)a.push('Valanghe: '+esc(d.valangheErrore.charAt(0).toLowerCase()+d.valangheErrore.slice(1))+'.');
    if(v.length&&v[v.length-1].data<=oggi)a.push('Il bollettino valanghe di domani non è ancora uscito (di solito arriva nel pomeriggio).');
    return a.map(x=>`<li>${x}</li>`).join('')};
  $('avvisi').innerHTML=avvisi(kAtt);
}).catch(()=>{$('err').style.display='block';$('upd').textContent='';nonCaricato()});
const dlg=$('mappaDlg');
if(dlg&&dlg.showModal){
  document.querySelector('a.mappa').addEventListener('click',e=>{e.preventDefault();dlg.classList.remove('zoom');dlg.showModal()});
  $('mappaX').addEventListener('click',()=>dlg.close());
  $('mappaZ').addEventListener('click',()=>{dlg.classList.toggle('zoom');$('mappaZ').textContent=dlg.classList.contains('zoom')?'Riduci':'Ingrandisci'});
  dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
  dlg.addEventListener('close',()=>{$('mappaZ').textContent='Ingrandisci'});
}
}
