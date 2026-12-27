import json,subprocess,sys,time
p=subprocess.Popen(["codex","app-server"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
def send(m): p.stdin.write(json.dumps(m)+"\n"); p.stdin.flush()
def wait(id_):
    while True:
        m=json.loads(p.stdout.readline())
        if m.get("id")==id_: return m
send({"id":0,"method":"initialize","params":{"clientInfo":{"name":"probe","version":"0"}}}); wait(0)
send({"method":"initialized"})
send({"id":1,"method":"thread/start","params":{"cwd":sys.argv[1]}}); r=wait(1); tid=r["result"]["thread"]["id"]
send({"id":2,"method":"thread/inject_items","params":{"threadId":tid,"items":[
 {"type":"message","role":"user","content":[{"type":"input_text","text":"My secret word is pelican. Remember it."}]},
 {"type":"message","role":"assistant","content":[{"type":"output_text","text":"Noted."}]}]}})
print("inject:",json.dumps(wait(2))[:200])
send({"id":3,"method":"turn/start","params":{"threadId":tid,"effort":"low","input":[{"type":"text","text":"What is my secret word? Reply with the word only."}]}})
text=""
while True:
    m=json.loads(p.stdout.readline())
    if m.get("method")=="item/completed" and m["params"]["item"].get("type")=="agentMessage": text=m["params"]["item"].get("text","")
    if m.get("method")=="turn/completed": break
print("answer:",text); p.terminate()
