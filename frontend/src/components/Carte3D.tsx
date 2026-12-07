import { useEffect, useRef, useState } from "react";
import { BLEU_BANQUE, JAUNE, LARGEUR, HAUTEUR, polygones, teinte, valeurCom, valeurDep, type Calque, type Carte, type Contours } from "./carte";

type Props = { carte: Carte; contours: Contours; calque: Calque; rotation: boolean; nomsDep: Record<string, string>;
  surIndisponible: () => void };

// Vue 3D : départements en relief (hauteur et couleur selon le nombre de points), une colonne par commune servie.
// three.js est chargé seulement quand la vue s'affiche, pour garder l'application légère.
export default function Carte3D({ carte, contours, calque, rotation, nomsDep, surIndisponible }: Props) {
  const zone = useRef<HTMLDivElement>(null);
  const [bulle, setBulle] = useState<{ x: number; y: number; titre: string; ligne: string } | null>(null);
  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;

  useEffect(() => {
    let arrete = false;
    let nettoyer = () => {};
    import("three").then((THREE) => {
      const el = zone.current;
      if (!el || arrete) return;
      let rendu: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        rendu = new THREE.WebGLRenderer({ antialias: true });
      } catch {
        surIndisponible();
        return;
      }
      const largeur = el.clientWidth, hauteur = el.clientHeight;
      rendu.setPixelRatio(Math.min(2, window.devicePixelRatio));
      rendu.setSize(largeur, hauteur);
      rendu.setClearColor(0xdfe5f5);
      rendu.shadowMap.enabled = true;
      el.appendChild(rendu.domElement);

      const scene = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(38, largeur / hauteur, 1, 4000);
      scene.add(new THREE.AmbientLight(0xffffff, 1.6));
      const soleil = new THREE.DirectionalLight(0xffffff, 2.2);
      soleil.position.set(-260, 520, 360);
      soleil.castShadow = true;
      soleil.shadow.mapSize.set(2048, 2048);
      Object.assign(soleil.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 10, far: 1600 });
      scene.add(soleil);
      const sol = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1100), new THREE.ShadowMaterial({ opacity: 0.18 }));
      sol.rotation.x = -Math.PI / 2;
      sol.receiveShadow = true;
      scene.add(sol);

      const parDep = Object.fromEntries(carte.departements.map((d) => [d.code, d]));
      const max = Math.max(1, ...carte.departements.map((d) => valeurDep(d, calque)));
      const cibles: InstanceType<typeof THREE.Mesh>[] = [];
      const reliefs: InstanceType<typeof THREE.Mesh>[] = [];
      contours.features.forEach((f) => {
        const d = parDep[f.properties.code];
        const v = valeurDep(d, calque), t = Math.sqrt(v / max), h = 6 + t * 22;
        polygones(f.geometry).forEach((poly) => {
          const forme = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x - LARGEUR / 2, -(y - HAUTEUR / 2))));
          const g = new THREE.ExtrudeGeometry(forme, { depth: h, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 1 });
          g.rotateX(-Math.PI / 2);
          const m = new THREE.Mesh(g, [
            new THREE.MeshStandardMaterial({ color: new THREE.Color(teinte(v, max)), roughness: 0.75, metalness: 0.05 }),
            new THREE.MeshStandardMaterial({ color: new THREE.Color(teinte(Math.min(max, v * 1.6 + max * 0.08), max)), roughness: 0.8 }),
          ]);
          m.castShadow = true;
          m.receiveShadow = true;
          m.userData = { titre: f.properties.nom, ligne: `${(d?.caisse ?? 0) + (d?.banque ?? 0)} points : ${d?.caisse ?? 0} de caisses, ${d?.banque ?? 0} bancaires` };
          scene.add(m);
          reliefs.push(m);
          cibles.push(m);
        });
      });

      const rayon = new THREE.Raycaster();
      const hauteurSous = (x: number, z: number) => {
        rayon.set(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0));
        const h = rayon.intersectObjects(reliefs);
        return h.length ? h[0].point.y : 8;
      };
      carte.communes.filter((c) => valeurCom(c, calque) > 0).forEach((c) => {
        const [px, py] = [((c.lon + 74.5) / 2.9) * LARGEUR - LARGEUR / 2, ((20.12 - c.lat) / 2.14) * HAUTEUR - HAUTEUR / 2];
        const base = hauteurSous(px, py);
        const ajouter = (n: number, couleur: string, dx: number) => {
          if (!n) return;
          const h = Math.sqrt(n) * 13;
          const m = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, h, 16),
            new THREE.MeshStandardMaterial({ color: new THREE.Color(couleur), roughness: 0.45, metalness: 0.1 }));
          m.position.set(px + dx, base + h / 2, py);
          m.castShadow = true;
          m.userData = { titre: `${c.nom} (${nomsDep[c.departement] ?? c.departement})`, ligne: `${c.caisse} point(s) de caisses · ${c.banque} présence(s) bancaire(s)` };
          scene.add(m);
          cibles.push(m);
        };
        const deux = calque === "tous" && c.caisse > 0 && c.banque > 0;
        if (calque !== "banque") ajouter(c.caisse, JAUNE, deux ? -3 : 0);
        if (calque !== "caisse") ajouter(c.banque, BLEU_BANQUE, deux ? 3 : 0);
      });

      let az = -0.35, elev = 0.95, dist = 760;
      const placer = () => {
        cam.position.set(Math.sin(az) * Math.cos(elev) * dist, Math.sin(elev) * dist, Math.cos(az) * Math.cos(elev) * dist);
        cam.lookAt(0, 0, 10);
      };
      placer();

      let glisse: { x: number; y: number; az: number; elev: number } | null = null;
      const souris = new THREE.Vector2();
      const bas = (e: PointerEvent) => { glisse = { x: e.clientX, y: e.clientY, az, elev }; el.setPointerCapture(e.pointerId); };
      const haut = () => { glisse = null; };
      const bouge = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        if (glisse) {
          az = glisse.az - (e.clientX - glisse.x) * 0.008;
          elev = Math.max(0.25, Math.min(1.45, glisse.elev + (e.clientY - glisse.y) * 0.006));
          placer();
          setBulle(null);
          return;
        }
        souris.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        rayon.setFromCamera(souris, cam);
        const touche = rayon.intersectObjects(cibles)[0];
        setBulle(touche ? { x: Math.min(r.width - 250, e.clientX - r.left + 12), y: e.clientY - r.top + 12,
          titre: touche.object.userData.titre, ligne: touche.object.userData.ligne } : null);
      };
      const molette = (e: WheelEvent) => { e.preventDefault(); dist = Math.max(360, Math.min(1300, dist * (1 + Math.sign(e.deltaY) * 0.08))); placer(); };
      const sortie = () => setBulle(null);
      el.addEventListener("pointerdown", bas);
      el.addEventListener("pointerup", haut);
      el.addEventListener("pointermove", bouge);
      el.addEventListener("pointerleave", sortie);
      el.addEventListener("wheel", molette, { passive: false });

      let anim = 0;
      const boucle = () => {
        if (rotationRef.current && !glisse) { az += 0.004; placer(); }
        rendu.render(scene, cam);
        anim = requestAnimationFrame(boucle);
      };
      boucle();

      nettoyer = () => {
        cancelAnimationFrame(anim);
        el.removeEventListener("pointerdown", bas);
        el.removeEventListener("pointerup", haut);
        el.removeEventListener("pointermove", bouge);
        el.removeEventListener("pointerleave", sortie);
        el.removeEventListener("wheel", molette);
        scene.traverse((o) => {
          const m = o as InstanceType<typeof THREE.Mesh>;
          if (m.geometry) m.geometry.dispose();
          const mat = m.material as unknown;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else if (mat && typeof (mat as { dispose?: () => void }).dispose === "function") (mat as { dispose: () => void }).dispose();
        });
        rendu.dispose();
        el.removeChild(rendu.domElement);
      };
    }).catch(() => surIndisponible());
    return () => { arrete = true; nettoyer(); };
  }, [carte, contours, calque, nomsDep, surIndisponible]);

  return (
    <div ref={zone} className="relative h-[520px] w-full cursor-grab touch-none overflow-hidden rounded-xl bg-[#dfe5f5]"
      role="img" aria-label="Carte en 3D des points de service financiers par département et par commune">
      {bulle && (
        <div className="pointer-events-none absolute z-10 max-w-[240px] rounded-lg border border-champ bg-white px-2.5 py-1.5 text-xs text-texte"
          style={{ left: bulle.x, top: bulle.y }}>
          <strong className="text-marine">{bulle.titre}</strong><br />{bulle.ligne}
        </div>
      )}
    </div>
  );
}
