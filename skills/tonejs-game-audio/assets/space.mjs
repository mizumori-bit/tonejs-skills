// Right-handed Three.js coordinates. One world unit is assumed to be one metre.
export function pointSource(ctx,out,{x,y,z},refDistance=2,rolloff=1.2) {
  if(![x,y,z,refDistance,rolloff].every(Number.isFinite)||refDistance<=0||rolloff<0)
    throw RangeError('invalid position or distance')
  const p=ctx.createPanner()
  p.panningModel='equalpower'
  p.distanceModel='inverse'
  p.refDistance=refDistance
  p.rolloffFactor=rolloff
  if(p.positionX) {
    p.positionX.value=x
    p.positionY.value=y
    p.positionZ.value=z
  } else p.setPosition(x,y,z)
  p.connect(out)
  return p
}

// Create once and call the returned function after the camera moves.
// Omit if THREE.AudioListener already updates this same context.
export function cameraListener(ctx,camera) {
  const L=ctx.listener
  const eye=camera.position.clone(), front=eye.clone(), up=eye.clone()
  const q=camera.quaternion.clone()
  return ()=>{
    camera.getWorldPosition(eye)
    camera.getWorldQuaternion(q)
    front.set(0,0,-1).applyQuaternion(q)
    up.set(0,1,0).applyQuaternion(q)
    if(!L.positionX) {
      L.setPosition(eye.x,eye.y,eye.z)
      L.setOrientation(front.x,front.y,front.z,up.x,up.y,up.z)
      return
    }
    for (const [name,v] of [['position',eye],['forward',front],['up',up]])
      for (const axis of ['x','y','z'])
        L[name+axis.toUpperCase()].setTargetAtTime(v[axis],ctx.currentTime,.012)
  }
}
