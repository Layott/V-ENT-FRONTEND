import re,sys,os
S=sys.argv[1]; R=lambda p:open(p,encoding='utf8').read(); h=R('docs/mockups/crowd-games.html')
faces='\n'.join(re.findall(r'@font-face \{[^}]*\}',h)); qr=re.search(r"viewBox=\"0 0 (\d+) .*?d=\"([^\"]+)\"",h)
open(os.path.join(S,'sheet.html'),'w',encoding='utf8').write('<!doctype html><meta charset=utf-8><style>'+faces+'body{margin:0;background:#777;display:grid;grid-template-columns:repeat(3,1fr);gap:6px;font:12px Arial}canvas{width:100%;display:block}</style><body><script>'+R('public/crowd/stage.js')+'\nconst QRD={size:%s,d:"%s"};const FATES=[176,121,97].map((n,i)=>CrowdStage.fates(Math.min(130,n>=176?130:Math.round(n/176*130)),i*31+7));\n'%qr.groups()+R(os.path.join(S,'scenes.js'))+'''
const F=JSON.parse(decodeURIComponent(location.hash.slice(1)));
document.fonts.load('600 20px "ClashGrotesk-Variable"');document.fonts.load('700 20px Fraunces');
document.fonts.ready.then(()=>{let ms=[];for(const f of F){const c=document.createElement('canvas');c.width=1280;c.height=720;document.body.append(c);const x=c.getContext('2d');x.scale(2/3,2/3);const o={q:0,tiktok:false,place:50,won:2,left:99,clock:f.t+3,...f};try{CrowdStage.create(x).draw(scene(o),f.t,f.prev?{scene:scene({...o,...f.prev}),t:f.prev.t}:null)}catch(e){document.body.append(e.stack)}}})
</script>''')
