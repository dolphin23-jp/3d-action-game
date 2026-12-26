#!/usr/bin/env python3
"""
catalog_233.json ベースの汎用ハイデフ仕上げパイプライン。
out/<id><raw_suffix>_raw.glb から:
  1) align.txt & 実測メッシュ個別リグ JSON (art/src/gen3d/rigs/<id>.json) 生成
  2) Blender finish_highdef.py (1024px UV・ウェイト・ソケット)
  3) rebake_coherent.py (360°整合 1024px テクスチャ再ベイク)
  4) upgrade_all_deep_rigs_and_motions.py (多関節リグ + v5 クリップ + <2MB PNG ガード + MOTION_CATALOG.json 更新)
  5) tools/art/check.mjs 検品
までを一気通貫で実行する。
"""

import argparse
import json
import os
import subprocess
import sys
import time

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
GEN3D_DIR = os.path.dirname(os.path.abspath(__file__))
WORK_DIR = os.environ.get("GEN3D_WORK", os.path.expanduser("~/gen3d"))

sys.path.insert(0, GEN3D_DIR)
import run_phase2_highdef as rp2  # noqa: E402

SIZE_TRIS = {
    "XS": 7200,
    "S": 7600,
    "M": 7900,
    "L": 8600,
    "XL": 9600,
    "XXL": 10400,
}


# ターンアラウンド目視確認済みの骨格・リベイク補正辞書
STYLE_OVERRIDE = {
    "kodairyu":         {"rig_style": "quadruped", "rebake": "body_side_head_fb", "arch": "quadruped_heavy"},
    "hibanryu":         {"rig_style": "quadruped", "rebake": "body_side_head_fb", "arch": "quadruped_heavy"},
    "kanabou":          {"rig_style": "biped",     "rebake": "front_back",        "arch": "biped_heavy"},
    "kanabou_mihate":   {"rig_style": "biped",     "rebake": "front_back",        "arch": "biped_heavy"},
    "kuwamogu":         {"rig_style": "biped",     "rebake": "front_back"},
    "maruuroko":        {"rig_style": "biped_tail","rebake": "front_back"},
    "horafuki":         {"rig_style": "biped",     "rebake": "front_back"},
    "kamakuran":        {"rig_style": "biped",     "rebake": "front_back"},
    "kamakuran_mihate": {"rig_style": "biped",     "rebake": "front_back",        "hover": 0.0},
    "pachibi":          {"rig_style": "biped",     "rebake": "front_back"},
    "kineusa":          {"rig_style": "biped",     "rebake": "front_back",        "arch": "biped_agile", "hover": 0.0},
    "matsuryu_mihate":  {"rig_style": "quadruped", "rebake": "body_side_head_fb", "arch": "quadruped_heavy"},
    # Batch 1 L monsters
    "chikaboshi":       {"rig_style": "bird",         "rebake": "front_back"},
    "dokugasa_mihate":  {"rig_style": "floater_arms", "rebake": "front_back"},
    "henoheno":         {"rig_style": "floater_arms", "rebake": "front_back"},
    "higeakari":        {"rig_style": "biped_tail",   "rebake": "front_back"},
    "hikeri":           {"rig_style": "bird",         "rebake": "body_side_head_fb"},
    # Batch 2 L monsters
    "houkiboshi":       {"rig_style": "floater_tail", "rebake": "body_side_head_fb"},
    "kagehakari":       {"rig_style": "biped_tail",   "rebake": "front_back"},
    "karakurimaru":     {"rig_style": "biped",        "rebake": "front_back"},
    "kazebukuro_mihate":{"rig_style": "floater_arms", "rebake": "front_back"},
    "kiraboshi":        {"rig_style": "floater_arms", "rebake": "front_back"},
    "kiriga":           {"rig_style": "bird",         "rebake": "front_back"},
    "kohakubane":       {"rig_style": "bird",         "rebake": "front_back"},
    # Batch 3 L monsters
    "matsuryu":         {"rig_style": "quadruped",    "rebake": "body_side_head_fb", "arch": "quadruped_heavy"},
    "meiseki":          {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_heavy"},
    "minawa":           {"rig_style": "floater_arms", "rebake": "front_back"},
    "nuritsubushi":     {"rig_style": "biped_tail",   "rebake": "front_back"},
    "okibi":            {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_heavy"},
    "raiseki":          {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_heavy"},
    "renbuki":          {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_agile"},
    "sakigake":         {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_heavy"},
    "sorautai":         {"rig_style": "bird",         "rebake": "front_back"},
    # Mini Wave B & C verified turnaround overrides
    "tamahanabi":       {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "abekobe":          {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "dokumidori":       {"rig_style": "bird",         "rebake": "front_back",        "arch": "bird"},
    "fukumaneki":       {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "kaitou":           {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_agile"},
    "nobusuma":         {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "shiomachi":        {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_agile"},
    # Mini Wave D-G verified turnaround overrides
    "agehibari":        {"rig_style": "bird",         "rebake": "front_back",        "arch": "bird"},
    "fukumochi":        {"rig_style": "bird",         "rebake": "front_back",        "arch": "bird"},
    "yoimachi":         {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "hanegai":          {"rig_style": "floater_arms", "rebake": "front_back",        "arch": "spirit_floater"},
    "kayane":           {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "komaneki":         {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "kororin_mihate":   {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "kosodoro":         {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "mizugomori":       {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "moguta":           {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "momoppa":          {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "mowatake":         {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "mowatake_mihate":  {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "onikko":           {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "onikko_mihate":    {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "pettan":           {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "sorakko":          {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "sumikoro":         {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    "urokoro":          {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_cute"},
    "zenmaiko":         {"rig_style": "biped",        "rebake": "front_back",        "arch": "biped_cute"},
    # MV Waves 1-7 verified turnaround overrides
    "tonboryu_mihate":  {"rig_style": "bird",         "rebake": "body_side_head_fb", "arch": "insect_fairy"},
    "torokkon":         {"rig_style": "floater_tuft", "rebake": "body_side_head_fb", "arch": "spirit_floater"},
    "yukienaga":        {"rig_style": "bird",         "rebake": "body_side_head_fb", "arch": "bird"},
    "namibari":         {"rig_style": "whale",        "rebake": "body_side_head_fb", "arch": "serpent_dragon"},
    "yamianko":         {"rig_style": "whale",        "rebake": "body_side_head_fb", "arch": "spirit_floater"},
    "hagoromo":         {"rig_style": "biped_tail",   "rebake": "front_back",        "arch": "biped_agile"},
    "yuukage":          {"rig_style": "bird",         "rebake": "front_back",        "arch": "insect_fairy"},
    "hanekoma":         {"rig_style": "quadruped",    "rebake": "body_side_head_fb", "arch": "quadruped_agile"},
    "nagakubi":         {"rig_style": "quadruped",    "rebake": "body_side_head_fb", "arch": "quadruped_heavy"},
    "akatsuchi":        {"rig_style": "quadruped",    "rebake": "body_side_head_fb", "arch": "quadruped_heavy"},
    "ankoro":           {"rig_style": "whale",        "rebake": "body_side_head_fb", "arch": "spirit_floater"},
    "gaikouo":          {"rig_style": "whale",        "rebake": "body_side_head_fb", "arch": "spirit_floater"},
    "hariko":           {"rig_style": "whale",        "rebake": "body_side_head_fb", "arch": "spirit_floater"},
    "itomaki_mihate":   {"rig_style": "quadruped",    "rebake": "body_side_head_fb", "arch": "quadruped_agile"},
    "moyamushi":        {"rig_style": "serpent",      "rebake": "body_side_head_fb", "arch": "serpent_dragon"},
    "sunaoyogi":        {"rig_style": "quadruped",    "rebake": "body_side_head_fb", "arch": "quadruped_agile"},
    "tobiko":           {"rig_style": "manta_wing",   "rebake": "body_side_head_fb", "arch": "bird"},
    "yagori":           {"rig_style": "quadruped",    "rebake": "body_side_head_fb", "arch": "quadruped_agile"},
    "yagori_mihate":    {"rig_style": "quadruped",    "rebake": "body_side_head_fb", "arch": "insect_fairy"},
}


def load_catalog() -> dict[str, dict]:
    p = os.path.join(REPO_ROOT, "art", "src", "phase2", "catalog_233.json")
    with open(p, "r", encoding="utf-8") as f:
        return {e["id"]: e for e in json.load(f)}


def derive_spec(sid: str, cat_entry: dict) -> dict:
    if sid in rp2.SPECIES_SPEC:
        spec = dict(rp2.SPECIES_SPEC[sid])
        if sid in STYLE_OVERRIDE:
            spec.update(STYLE_OVERRIDE[sid])
        return spec

    size = cat_entry.get("size", "M")
    height = float(cat_entry.get("height_m", 1.2) or 1.2)
    height = max(0.35, min(3.8, height))
    # check.mjs requires grounded GLB origin (minY=0.0); game runtime adds float offset dynamically.
    hover = 0.0
    shape = cat_entry.get("shape", "biped")
    arch = cat_entry.get("rig_arch", "biped_cute")
    types = set(cat_entry.get("types", []))
    ride_kind = (cat_entry.get("ride") or {}).get("kind", "")
    tris = SIZE_TRIS.get(size, 7900)

    # rig_style と rebake モードを shape / rig_arch から決定
    if arch == "winged_dragon":
        rig_style = "winged_dragon"
        rebake = "front_back"
    elif shape == "quadruped":
        rig_style = "quadruped"
        rebake = "body_side_head_fb"
    elif shape == "bird":
        if "dragon" in types and size in ("L", "XL", "XXL"):
            rig_style = "winged_dragon"
        elif ride_kind == "water" or "water" in types:
            rig_style = "manta_wing"
        else:
            rig_style = "bird"
        rebake = "front_back"
    elif shape == "serpent":
        rig_style = "whale" if ("water" in types and ("ice" in types or size in ("L", "XL") and "whale" in cat_entry.get("art", "").lower())) else "serpent"
        rebake = "quadruped_side_eye" if rig_style == "whale" else "front_back"
    elif shape == "floater":
        art_l = cat_entry.get("art", "").lower()
        if any(w in art_l for w in ("arm", "hand", "sleeve", "claw", "fan")):
            rig_style = "floater_arms"
        elif any(w in art_l for w in ("tentacle", "tassel", "ribbon", "skirt", "petal", "jelly")):
            rig_style = "floater_tuft"
        else:
            rig_style = "floater_tail"
        rebake = "front_back"
    elif shape == "blob":
        rig_style = "floater_tuft"
        rebake = "front_back"
    else:
        art_l = cat_entry.get("art", "").lower()
        rig_style = "biped_tail" if any(w in art_l for w in ("tail", "dragon", "lizard", "dino", "fox", "cat", "dog", "monkey")) else "biped"
        rebake = "front_back"

    spec = {
        "height": round(height, 3),
        "tris": int(tris),
        "arch": arch,
        "rig_style": rig_style,
        "rebake": rebake,
        "hover": round(hover, 3),
        "uniques": [],
    }
    if sid in STYLE_OVERRIDE:
        spec.update(STYLE_OVERRIDE[sid])
    return spec


def finish_one(sid: str, spec: dict, raw_suffix: str, out_glb: str,
               force_rig: bool, skip_rebake: bool, benv: dict, vpy: str):
    t0 = time.time()
    raw_rel = f"out/{sid}{raw_suffix}_raw.glb"
    raw_abs = os.path.join(WORK_DIR, raw_rel)
    if not os.path.exists(raw_abs):
        raise FileNotFoundError(f"Missing raw mesh: {raw_abs}")

    rp2.SPECIES_SPEC[sid] = spec
    rp2.ensure_align_txt(sid)

    # finish_highdef.py reads raw_glb directly; temporarily symlink/pass raw_abs if custom suffix
    if raw_suffix == "":
        rp2.generate_fitted_rig_json(sid, force=force_rig)
    else:
        # generate_fitted_rig_json expects out/<sid>_raw.glb
        std_raw = os.path.join(WORK_DIR, "out", f"{sid}_raw.glb")
        tmp_swapped = False
        bak_raw = std_raw + ".bak_bench"
        try:
            if os.path.exists(std_raw):
                os.rename(std_raw, bak_raw)
            os.symlink(raw_abs, std_raw)
            tmp_swapped = True
            rp2.generate_fitted_rig_json(sid, force=True)
        finally:
            if tmp_swapped:
                os.unlink(std_raw)
                if os.path.exists(bak_raw):
                    os.rename(bak_raw, std_raw)

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    rp2.run_cmd([
        "blender", "--background", "--python-exit-code", "1",
        "--python", os.path.join(GEN3D_DIR, "finish_highdef.py"), "--",
        raw_rel, sid, str(spec["height"]), str(spec["tris"]), out_glb,
    ], cwd=WORK_DIR, env=benv)

    if not skip_rebake:
        rp2.run_cmd([
            vpy, os.path.join(GEN3D_DIR, "rebake_coherent.py"),
            "--mode", spec["rebake"], out_glb,
        ], cwd=REPO_ROOT)

    print(f"[FINISH BASE OK] {sid} in {time.time() - t0:.1f}s -> {out_glb}", flush=True)


def main():
    ap = argparse.ArgumentParser(description="Batch high-def Blender finish + rebake + deep rig v5 + art check")
    ap.add_argument("ids", nargs="+")
    ap.add_argument("--raw-suffix", default="")
    ap.add_argument("--out-dir", default=os.path.join(REPO_ROOT, "public", "models", "monster"))
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--force-rig", action="store_true")
    ap.add_argument("--skip-rebake", action="store_true")
    ap.add_argument("--skip-deep", action="store_true")
    ap.add_argument("--skip-check", action="store_true")
    ap.add_argument("--no-catalog", action="store_true")
    a = ap.parse_args()

    cat = load_catalog()
    benv = rp2.clean_blender_env()
    vpy = rp2.venv_python()

    built_glbs = []
    failed = []
    for idx, sid in enumerate(a.ids, 1):
        if sid not in cat and sid not in rp2.SPECIES_SPEC:
            print(f"[ERROR] {sid} not found in catalog_233.json", flush=True)
            failed.append(sid)
            continue
        spec = derive_spec(sid, cat.get(sid, {}))
        out_glb = os.path.join(a.out_dir, f"{sid}.glb")
        print(f"=== [{idx}/{len(a.ids)}] {sid} (H={spec['height']}m tris={spec['tris']} style={spec['rig_style']} rebake={spec['rebake']} hover={spec['hover']}) ===", flush=True)
        try:
            finish_one(sid, spec, a.raw_suffix, out_glb, a.force_rig, a.skip_rebake, benv, vpy)
            built_glbs.append(out_glb)
        except Exception as e:
            print(f"[FAIL] {sid}: {e}", flush=True)
            failed.append(sid)

    if built_glbs and not a.skip_deep:
        cmd = [
            "/usr/bin/python3", os.path.join(GEN3D_DIR, "upgrade_all_deep_rigs_and_motions.py"),
            "--workers", str(a.workers),
        ]
        if a.no_catalog:
            cmd += ["--catalog", ""]
        cmd += built_glbs
        rp2.run_cmd(cmd, cwd=REPO_ROOT)

    if built_glbs and not a.skip_check:
        bad_chk = []
        for g in built_glbs:
            r = subprocess.run(["node", os.path.join(REPO_ROOT, "tools", "art", "check.mjs"), g], cwd=REPO_ROOT)
            if r.returncode != 0:
                bad_chk.append(os.path.basename(g))
        if bad_chk:
            print(f"[CHECK FAIL] {bad_chk}", flush=True)
            failed.extend(bad_chk)

    if failed:
        print(f"[SUMMARY] FAILED={len(failed)}: {failed}", flush=True)
        return 1
    print(f"[SUMMARY] ALL {len(built_glbs)} PASSED", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
