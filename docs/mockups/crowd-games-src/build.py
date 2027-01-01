import re,subprocess,sys,os
S=sys.argv[1]; R=lambda n:open(os.path.join(S,n),encoding='utf8').read()
faces='\n'.join(re.findall(r'@font-face \{[^}]*\}',open('docs/mockups/party-games.html',encoding='utf8').read()))
qr=''
for root in ('.','../V-ENT-FRONTEND'):
    if os.path.isdir(root+'/node_modules/qrcode'):
        qr=subprocess.run(['node',os.path.join(S,'qr.cjs'),os.path.abspath(root)],capture_output=True,text=True,check=True).stdout; break
assert qr.startswith('<svg'),'no qrcode library'
stage=open('public/crowd/stage.js',encoding='utf8').read()
size,d=re.search(r'viewBox="0 0 (\d+) .*?d="([^"]+)"',qr).groups()
scenes='const QRD={size:%s,d:"%s"},FATES=[176,121,97].map((n,i)=>CrowdStage.fates(n>=176?130:Math.round(n/176*130),i*31+7));\n'%(size,d)+R('scenes.js')
h='<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><link rel="icon" href="data:,"><meta name="viewport" content="width=device-width, initial-scale=1"><title>V-ENT Crowd Games</title>\n<style>\n'+faces+'\n'+R('style.css')+'</style></head><body>\n'+R('body.html')+'<script>\nconst QR='+repr(qr)+';\n'+stage+'\n'+scenes+'\n'+R('app.js')+'</script></body></html>\n'
assert not any(chr(c) in h for c in (0x2013,0x2014)); assert not re.search(r'(src|href)="(?!data:|\$\{s\.photo\.src\})',h)
open('docs/mockups/crowd-games.html','w',encoding='utf8',newline='\n').write(h); print(len(h))
