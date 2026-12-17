import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
/** Останній дотик: плівкова крива, холодні тіні й теплий вогонь, зерно, контузія. */
export class Post {
  c: EffectComposer;
  bloom: UnrealBloomPass;
  f: ShaderPass;
  u: any;
  constructor(
    public r: THREE.WebGLRenderer,
    s: THREE.Scene,
    cam: THREE.Camera,
    w: number,
    h: number,
    msaa: number,
  ) {
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: msaa });
    this.c = new EffectComposer(r, rt);
    this.c.setPixelRatio(1);
    this.c.setSize(w, h);
    this.c.addPass(new RenderPass(s, cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.42, 0.72, 0.95);
    this.c.addPass(this.bloom);
    this.f = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uT: { value: 0 },
        uHurt: { value: 0 },
        uDaze: { value: 0 },
        uFade: { value: 0 },
        uAim: { value: 0 },
        uDawn: { value: 0 },
        uExp: { value: 1.7 },
        uAsp: { value: w / h },
      },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse;uniform float uT,uHurt,uDaze,uFade,uAim,uDawn,uExp,uAsp;
      float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
      void main(){vec2 p=v-.5;float r=dot(p*vec2(uAsp*.62,1.),p*vec2(uAsp*.62,1.));vec2 d=p*r*(.006+uDaze*.05+uHurt*.012);vec3 c;
        if(uDaze>.02){c=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*.785+uT*.6;vec2 o=vec2(cos(a),sin(a)*uAsp)*uDaze*(.006+r*.02);c+=vec3(texture2D(tDiffuse,v+o+d).r,texture2D(tDiffuse,v+o).g,texture2D(tDiffuse,v+o-d).b);}c/=8.;}
        else c=vec3(texture2D(tDiffuse,v+d).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v-d).b);
        c*=uExp;c*=1.-smoothstep(.12,.78,r)*(.62+uAim*.28);c=aces(c);float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,c*vec3(.90,1.0,1.12)+vec3(.0,.006,.014),(1.-smoothstep(0.,.35,l))*(1.-uDawn*.7));c=mix(vec3(l),c,1.06-uHurt*.55-uDaze*.5);c=mix(c,c*c*(3.-2.*c),.22);
        c=mix(c,vec3(.30,.015,.01)*(.35+l),uHurt*smoothstep(.10,.62,r)*.85);c+=(h(floor(gl_FragCoord.xy)+fract(uT*7.3)*811.)-.5)*.009*(1.-l*.6);c*=1.-uFade;
        gl_FragColor=vec4(pow(max(c,0.),vec3(1./2.2)),1.);}`,
    });
    this.c.addPass(this.f);
    this.u = this.f.uniforms;
  }
  size(w: number, h: number) {
    this.c.setSize(w, h);
    this.u.uAsp.value = w / h;
  }
  render(dt: number) {
    this.c.render(dt);
  }
}
