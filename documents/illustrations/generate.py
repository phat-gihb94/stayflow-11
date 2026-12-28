"""Tạo ảnh minh họa bằng ComfyUI đang chạy ở máy này. Cách dùng: README.md cùng thư mục.
python3 generate.py <jobs.json> <thư mục kết quả>; mỗi job: {name, w, h, seeds, prompt, model?, ref?}"""
import json,sys,time,urllib.request,urllib.parse,uuid,os
B="http://127.0.0.1:8188"; D=sys.argv[2]; os.makedirs(D,exist_ok=True)
def api(p,d=None,raw=False):
    r=urllib.request.urlopen(urllib.request.Request(B+p,json.dumps(d).encode() if d is not None else None,{"Content-Type":"application/json"}),timeout=60).read()
    return r if raw else json.loads(r)
def upload(path):
    b=uuid.uuid4().hex; n="sf_"+os.path.basename(path)
    body=(f'--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}\r\nContent-Disposition: form-data; name="image"; filename="{n}"\r\nContent-Type: image/png\r\n\r\n').encode()+open(path,'rb').read()+f'\r\n--{b}--\r\n'.encode()
    return json.loads(urllib.request.urlopen(urllib.request.Request(B+"/upload/image",body,{"Content-Type":f"multipart/form-data; boundary={b}"})).read())["name"]
def wf(j,seed):
    k=j.get("model","z")=="klein"
    N=lambda c,**i:{"class_type":c,"inputs":i}
    w={"1":N("UNETLoader",unet_name="flux-2-klein-4b.safetensors" if k else "z_image_turbo_bf16.safetensors",weight_dtype="default"),
     "2":N("CLIPLoader",clip_name="qwen_3_4b.safetensors",type="flux2" if k else "lumina2"),
     "3":N("VAELoader",vae_name="flux2-vae.safetensors" if k else "ae.safetensors"),
     "4":N("CLIPTextEncode",text=j["prompt"],clip=["2",0]),"5":N("ConditioningZeroOut",conditioning=["4",0]),
     "6":N("EmptyFlux2LatentImage" if k else "EmptySD3LatentImage",width=j["w"],height=j["h"],batch_size=1)}
    m,pos,neg=["1",0],["4",0],["5",0]
    if not k: w["14"]=N("ModelSamplingAuraFlow",model=m,shift=3.0); m=["14",0]
    if j.get("ref"):
        w["10"]=N("LoadImage",image=upload(os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])),j["ref"]))); w["12"]=N("VAEEncode",pixels=["10",0],vae=["3",0])
        w["13"]=N("ReferenceLatent",conditioning=pos,latent=["12",0]); w["16"]=N("ReferenceLatent",conditioning=neg,latent=["12",0]); pos,neg=["13",0],["16",0]
    w["7"]=N("KSampler",model=m,positive=pos,negative=neg,latent_image=["6",0],seed=seed,steps=4 if k else 9,cfg=1.0,sampler_name="euler" if k else "res_multistep",scheduler="simple",denoise=1.0)
    w["8"]=N("VAEDecode",samples=["7",0],vae=["3",0]); w["9"]=N("SaveImage",images=["8",0],filename_prefix="stayflow/"+j["name"])
    return w
ids=[]
for j in json.load(open(sys.argv[1])):
    for s in j["seeds"]: ids.append((j["name"],s,api("/prompt",{"prompt":wf(j,s)})["prompt_id"]))
for n,s,i in ids:
    while True:
        h=api("/history/"+i).get(i)
        if h: break
        time.sleep(1)
    im=[x for o in h["outputs"].values() for x in o.get("images",[])]
    if not im: print(n,s,"LỖI",json.dumps(h["status"])[-400:]); continue
    open(f"{D}/{n}_{s}.png","wb").write(api("/view?"+urllib.parse.urlencode(im[0]),raw=True)); print(n,s,"ok",flush=True)
