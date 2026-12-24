"""Supply the same speech sampler as CompanionPlayer to a local copy of the W3 probe.

The canonical check and all receipts remain untouched. This diagnostic cannot pass C2.
"""
from hashlib import sha256
from pathlib import Path
c2=Path.home()/'Software/ws-avatar-build/streams/avatar-build/C2/pixel-proof.mjs'
source=c2.read_bytes()
assert sha256(source).hexdigest()=='77660ac89fc392a8af82adabdee8a550cc3fa6b2cdd3923ee3acf68370368ff7'
anchor=b'LayerProof.createLayeredPainter(pack,face,{loadImage:'
assert source.count(anchor)==1
adapted=source.replace(anchor,b'LayerProof.createLayeredPainter(pack,face,{pilotShapes:true,pilotMouth:MouthProof,loadImage:')
destination=Path(__file__).resolve().parents[4]/'out/offline/painter-deps-diagnostic.mjs'
destination.write_bytes(adapted)
print(sha256(adapted).hexdigest())
