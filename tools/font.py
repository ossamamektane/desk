# Rebuilds Desk's 2005 pixel font (font.js) from Wine's free Tahoma (LGPL). Download first:
#   https://gitlab.winehq.org/wine/wine/-/raw/master/fonts/tahoma.sfd and tahomabd.sfd into /tmp/wtahoma.sfd, /tmp/wtahomabd.sfd
# Then: python3 tools/font.py  (writes the two .woff files; paste them, base64, into font.js's R and B).
import base64,sys,re
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
P=100
def parse(path,size=11):
    L=open(path,encoding='latin-1').read().split('\n')
    i=next(k for k,l in enumerate(L) if l.startswith('BitmapFont: %d '%size))
    asc,desc=map(int,L[i].split()[3:5])
    g={}
    k=i+1
    while k<len(L) and not L[k].startswith('BitmapFont:') and not L[k].startswith('EndBitmapFont'):
        l=L[k]
        if l.startswith('BDFChar:'):
            a=list(map(int,l.split()[1:8])); _,enc,w,x0,x1,y0,y1=a
            k+=1; data=''
            while k<len(L) and not L[k].startswith(('BDFChar:','BitmapFont','EndBitmapFont','BDFRefChar')):
                data+=L[k].strip(); k+=1
            rows=[]
            if x1>=x0 and y1>=y0:
                raw=base64.a85decode(data) if data else b''
                bpr=(x1-x0+8)//8; n=y1-y0+1
                raw=raw.ljust(bpr*n,b'\0')
                for r in range(n):
                    bits=int.from_bytes(raw[r*bpr:(r+1)*bpr],'big'); tot=bpr*8
                    rows.append([(bits>>(tot-1-c))&1 for c in range(x1-x0+1)])
            g[enc]=(w,x0,y1,rows)
            continue
        k+=1
    return asc,desc,g
def build(path,out,name,style):
    asc,desc,g=parse(path)
    if 32 not in g and 160 in g: g[32]=g[160]
    order=['.notdef']; cmap={}; glyphs={}; metrics={}
    pen=TTGlyphPen(None); glyphs['.notdef']=pen.glyph(); metrics['.notdef']=(5*P,0)
    for enc,(w,x0,ytop,rows) in sorted(g.items()):
        if enc<0: continue
        n='u%04X'%enc; order.append(n); cmap[enc]=n
        pen=TTGlyphPen(None)
        for r,row in enumerate(rows):
            y=ytop-r; c=0
            while c<len(row):
                if row[c]:
                    s=c
                    while c<len(row) and row[c]: c+=1
                    X0=(x0+s)*P; X1=(x0+c)*P; Y0=y*P; Y1=(y+1)*P
                    pen.moveTo((X0,Y0)); pen.lineTo((X0,Y1)); pen.lineTo((X1,Y1)); pen.lineTo((X1,Y0)); pen.closePath()
                else: c+=1
        gl=pen.glyph(); glyphs[n]=gl
        metrics[n]=(w*P,min([(x0)*P]+[0]) if rows else 0)
    fb=FontBuilder(11*P,isTTF=True); fb.setupGlyphOrder(order); fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    for n in order:
        gl=glyphs[n]; gl.recalcBounds(fb.font['glyf']) if hasattr(gl,'recalcBounds') else None
    fb.setupHorizontalMetrics({n:(metrics[n][0],getattr(glyphs[n],'xMin',0) or 0) for n in order})
    fb.setupHorizontalHeader(ascent=asc*P,descent=-desc*P)
    fb.setupNameTable({'familyName':name,'styleName':style})
    fb.setupOS2(sTypoAscender=asc*P,sTypoDescender=-desc*P,usWinAscent=asc*P,usWinDescent=desc*P,usWeightClass=700 if style=='Bold' else 400)
    fb.setupPost(); fb.font.flavor='woff'; fb.save(out)
    print(out,len(order))
build('/tmp/wtahoma.sfd','desk-2005.woff','Desk 2005','Regular')
build('/tmp/wtahomabd.sfd','desk-2005-bold.woff','Desk 2005','Bold')
