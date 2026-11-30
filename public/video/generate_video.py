#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Génération de brouillons vidéo via la passerelle 01router (Seedance).

Usage :
  python generate_video.py generate --prompt "..." [--model seedance-2.0-mini]
        [--duration 5] [--resolution 480p] [--aspect 16:9]
        [--first-frame image.png|https://...] [--end-frame image.png|https://...]
        [--video ref.mp4|https://... --task extend]
        [--no-audio] [--out-dir drafts]

  python generate_video.py status <generation_id>
  python generate_video.py download <generation_id> --out-dir drafts
  python generate_video.py lastframe <video.mp4> [--out frame.png]

La clé est lue dans C:/Users/amo/.secrets/01router.txt — ne jamais la commit.
Les vidéos générées (mode t2v simple) n'ont pas besoin de first frame ;
pour la continuité entre clips, extraire la dernière frame du clip précédent
avec `lastframe` puis la passer en --first-frame (image-to-video).
"""
import argparse
import base64
import json
import mimetypes
import os
import sys
import time
import urllib.request
import urllib.error

BASE = "https://01router.com/api/v1"
KEY_PATH = "C:/Users/amo/.secrets/01router.txt"


def lire_cle():
    with open(KEY_PATH, "r", encoding="utf-8") as f:
        return f.read().strip()


def requete(method, path, body=None, timeout=60):
    url = path if path.startswith("http") else BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", "Bearer " + lire_cle())
    req.add_header("User-Agent",
                   "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
    if data:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")
        raise SystemExit("Erreur HTTP %s : %s" % (e.code, detail[:800]))


def source_image(valeur):
    """Accepte une URL https ou un fichier local (converti en data URI)."""
    if valeur.startswith("http://") or valeur.startswith("https://"):
        return valeur
    if valeur.startswith("data:"):
        return valeur
    mime = mimetypes.guess_type(valeur)[0] or "image/png"
    with open(valeur, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    return "data:%s;base64,%s" % (mime, b64)


def cmd_generate(args):
    entree = {"prompt": args.prompt}
    if args.first_frame:
        entree["image_url"] = source_image(args.first_frame)
    if args.end_frame:
        entree["end_image_url"] = source_image(args.end_frame)
    if args.video:
        entree["video_urls"] = [args.video if args.video.startswith("http") else
                                source_image(args.video)]
        entree["task"] = args.task
    if args.no_audio:
        entree["generate_audio"] = False
    entree["duration"] = args.duration
    entree["resolution"] = args.resolution
    entree["aspect_ratio"] = args.aspect

    body = {"model": args.model, "input": entree}
    rep = requete("POST", "/generations", body)
    gid = rep.get("id") or rep.get("generation_id")
    print("Génération lancée : %s" % gid)
    if not args.wait:
        print(json.dumps(rep, indent=1)[:1200])
        return
    # Attente : sondage toutes les 10 s
    for i in range(args.max_poll):
        time.sleep(10)
        etat = requete("GET", "/generations/%s" % gid)
        st = etat.get("status")
        print("[%3d] %s" % (i, st), flush=True)
        if st in ("succeeded", "completed"):
            print(json.dumps(etat.get("outputs"), indent=1))
            return
        if st in ("failed", "error", "cancelled"):
            print(json.dumps(etat, indent=1)[:1500])
            raise SystemExit("Génération échouée")
    raise SystemExit("Délai dépassé — relancer: python generate_video.py status %s" % gid)


def cmd_status(args):
    print(json.dumps(requete("GET", "/generations/%s" % args.gid), indent=1))


def cmd_download(args):
    etat = requete("GET", "/generations/%s" % args.gid)
    sorties = etat.get("outputs") or []
    os.makedirs(args.out_dir, exist_ok=True)
    if not sorties:
        raise SystemExit("Aucune sortie (statut: %s)" % etat.get("status"))
    for i, u in enumerate(sorties):
        url = u["url"] if isinstance(u, dict) else u
        ext = ".mp4"
        dest = os.path.join(args.out_dir, "%s%s" % (args.gid, ext)) if len(sorties) == 1 \
            else os.path.join(args.out_dir, "%s-%d%s" % (args.gid, i, ext))
        print("Télécharge %s -> %s" % (url, dest))
        urllib.request.urlretrieve(url, dest)
    print("OK")


def cmd_upload(args):
    # L'API n'accepte que des URLs http(s) : on dépose le fichier local sur un
    # hébergeur public et on renvoie le lien direct. Essaie catbox (permanent)
    # puis tmpfiles (60 min) en secours.
    import uuid

    def poster(url, champs, champ_fichier, nom_fichier, contenu):
        boundary = uuid.uuid4().hex
        parties = []
        for nom, val in champs:
            parties.append("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n"
                           % (boundary, nom, val))
        parties.append("--%s\r\nContent-Disposition: form-data; name=\"%s\"; "
                       "filename=\"%s\"\r\nContent-Type: application/octet-stream\r\n\r\n"
                       % (boundary, champ_fichier, nom_fichier))
        corps = "".join(parties).encode("utf-8") + contenu + ("\r\n--%s--\r\n" % boundary).encode()
        req = urllib.request.Request(url, data=corps, method="POST")
        req.add_header("Content-Type", "multipart/form-data; boundary=" + boundary)
        req.add_header("User-Agent",
                       "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read().decode("utf-8").strip()

    with open(args.file, "rb") as f:
        contenu = f.read()
    nom = os.path.basename(args.file)
    try:
        print(poster("https://catbox.moe/user/api.php",
                     [("reqtype", "fileupload")], "fileToUpload", nom, contenu))
        return
    except Exception as e:
        print("catbox a échoué (%s), essai tmpfiles" % e, file=sys.stderr)
    rep = poster("https://tmpfiles.org/api/v1/upload", [], "file", nom, contenu)
    # tmpfiles renvoie une page HTML, le lien direct est sous /dl/
    url = json.loads(rep)["data"]["url"]
    print(url.replace("tmpfiles.org/", "tmpfiles.org/dl/"))


def cmd_lastframe(args):
    # Extrait la dernière frame d'une vidéo via ffmpeg (pour la continuité).
    dest = args.out
    os.makedirs(os.path.dirname(os.path.abspath(dest)) or ".", exist_ok=True)
    cmd = ["ffmpeg", "-y", "-sseof", "-0.1", "-i", args.video,
           "-frames:v", "1", "-q:v", "2", dest]
    r = os.system(" ".join('"%s"' % c if " " in c else c for c in cmd))
    if r != 0:
        # Repli : dernière frame par durée
        os.system("ffmpeg -y -i %s -vf 'select=eq(n\\,0)' -frames:v 1 %s" % (args.video, dest))
    print("Frame écrite : %s" % dest)


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)

    g = sub.add_parser("generate")
    g.add_argument("--prompt", required=True)
    g.add_argument("--model", default="seedance-2.0-mini")
    g.add_argument("--duration", type=int, default=5)
    g.add_argument("--resolution", default="480p")
    g.add_argument("--aspect", default="16:9")
    g.add_argument("--first-frame", default=None)
    g.add_argument("--end-frame", default=None)
    g.add_argument("--video", default=None, help="URL vidéo pour extend/edit")
    g.add_argument("--task", default="extend", choices=["extend", "edit", "reference"])
    g.add_argument("--no-audio", action="store_true")
    g.add_argument("--out-dir", default="drafts")
    g.add_argument("--wait", action="store_true", help="attendre la fin et afficher les URLs")
    g.add_argument("--max-poll", type=int, default=60)
    g.set_defaults(func=cmd_generate)

    s = sub.add_parser("status")
    s.add_argument("gid")
    s.set_defaults(func=cmd_status)

    d = sub.add_parser("download")
    d.add_argument("gid")
    d.add_argument("--out-dir", default="drafts")
    d.set_defaults(func=cmd_download)

    lf = sub.add_parser("lastframe")
    lf.add_argument("video")
    lf.add_argument("--out", default="last-frame.png")
    lf.set_defaults(func=cmd_lastframe)

    u = sub.add_parser("upload")
    u.add_argument("file")
    u.set_defaults(func=cmd_upload)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
