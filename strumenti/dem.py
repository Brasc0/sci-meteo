import math, urllib.request, io, numpy as np
from PIL import Image
Z=14; _c={}
def tile(x,y):
    if (x,y) not in _c:
        u=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png'
        a=np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(u,timeout=60).read())).convert('RGB')).astype(np.float64)
        _c[(x,y)]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
    return _c[(x,y)]
def sample(LA,LO):
    n=2**Z; fx=(LO+180)/360*n; fy=(1-np.arcsinh(np.tan(np.radians(LA)))/np.pi)/2*n
    px=fx*256-0.5; py=fy*256-0.5
    x0=np.floor(px).astype(int); y0=np.floor(py).astype(int); ax=px-x0; ay=py-y0
    def g(X,Y):
        out=np.empty(X.shape)
        for (tx,ty) in set(zip((X//256).ravel(),(Y//256).ravel())):
            m=(X//256==tx)&(Y//256==ty); t=tile(tx,ty); out[m]=t[Y[m]%256,X[m]%256]
        return out
    return (g(x0,y0)*(1-ax)*(1-ay)+g(x0+1,y0)*ax*(1-ay)+g(x0,y0+1)*(1-ax)*ay+g(x0+1,y0+1)*ax*ay)
