import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
// @ts-ignore: пакет без описів типів
import { N8AOPass } from 'n8ao';
/** Камера: тінь у закутках, світіння, плівкова крива, зерно, контузія. Усе стримане, щоб не заважати дивитися. */
export class Post {
  c: EffectComposer;
  ao: any;
  plain: RenderPass;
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
    this.c = new EffectComposer(r, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }));
    this.c.setPixelRatio(1);
    this.ao = new N8AOPass(s, cam, w, h);
    Object.assign(this.ao.configuration, {
      aoRadius: 1.1,
      distanceFalloff: 0.9,
      intensity: 3.2,
      aoSamples: 12,
      denoiseSamples: 4,
      denoiseRadius: 10,
      halfRes: true,
      depthAwareUpsampling: true,
      gammaCorrection: false,
      color: new THREE.Color(0.004, 0.005, 0.008),
    });
    if (msaa) this.ao.beautyRenderTarget.samples = msaa;
    this.c.addPass(this.ao);
    this.plain = new RenderPass(s, cam);
    this.plain.enabled = false;
    this.c.addPass(this.plain);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.3, 0.8, 1.1);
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
        uBar: { value: 0 },
      },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse;uniform float uT,uHurt,uDaze,uFade,uAim,uDawn,uExp,uAsp,uBar;
      float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      // Крива AgX: яскраве вицвітає, як на плівці, а не горить чистим кольором
      vec3 agx(vec3 c){const mat3 a=mat3(.842479,.0423283,.0423756,.0784336,.878469,.0784336,.0792237,.0791661,.879142),b=mat3(1.19688,-.0528969,-.0529716,-.0980209,1.15190,-.0980435,-.0990297,-.0989612,1.15107);
        c=a*max(c,1e-10);c=clamp((log2(c)+12.47393)/16.5,0.,1.);vec3 x2=c*c,x4=x2*x2;c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
        float l=dot(c,vec3(.2126,.7152,.0722));c=pow(max(c,0.),vec3(1.22));c=l+(c-l)*1.22;return clamp(b*c,0.,1.);}
      void main(){vec2 p=v-.5;float r=dot(p*vec2(uAsp*.62,1.),p*vec2(uAsp*.62,1.));vec2 d=p*r*(.003+uDaze*.05+uHurt*.012);vec3 c;
        if(uDaze>.02){c=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*.785+uT*.6;vec2 o=vec2(cos(a),sin(a)*uAsp)*uDaze*(.006+r*.02);c+=vec3(texture2D(tDiffuse,v+o+d).r,texture2D(tDiffuse,v+o).g,texture2D(tDiffuse,v+o-d).b);}c/=8.;}
        else c=vec3(texture2D(tDiffuse,v+d).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v-d).b);
        c*=uExp;c*=1.-smoothstep(.10,.85,r)*(.46+uAim*.34);c=agx(c);float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,c*vec3(.93,1.0,1.08),(1.-smoothstep(.02,.42,l))*(1.-uDawn*.6));c=mix(vec3(l),c,1.04-uHurt*.55-uDaze*.5);
        c=mix(c,vec3(.30,.015,.01)*(.35+l),uHurt*smoothstep(.10,.62,r)*.85);c+=(h(floor(gl_FragCoord.xy)+fract(uT*7.3)*811.)-.5)*.022*(1.-l*.7);c*=1.-uFade;
        c*=step(abs(p.y),.5-uBar*max(0.,.5-.5*uAsp/2.39));gl_FragColor=vec4(c,1.);}`,
    });
    this.c.addPass(this.f);
    this.u = this.f.uniforms;
  }
  /** Без тіні в закутках: легший режим для слабших відеокарт. */
  shade(on: boolean) {
    if (this.ao.enabled === on) return;
    this.ao.enabled = on;
    this.plain.enabled = !on;
    for (const t of [this.c.renderTarget1, this.c.renderTarget2]) {
      t.samples = on ? 0 : 2;
      t.dispose();
    }
  }
  size(w: number, h: number) {
    this.c.setSize(w, h);
    this.u.uAsp.value = w / h;
  }
  render(dt: number) {
    this.c.render(dt);
  }
}
