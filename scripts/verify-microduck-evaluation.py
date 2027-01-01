"""Validate real evaluation files, export equivalence, repeatability and cancellation."""
import argparse
import hashlib
import http.cookiejar
import json
from pathlib import Path
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from microduck_service.common import PROJECT


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evaluation", required=True)
    args=parser.parse_args()
    client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    csrf=""

    def api(path,data=None):
        request=urllib.request.Request("http://127.0.0.1:8765/api/"+path,
                    headers={"Content-Type":"application/json","X-Microduck-CSRF":csrf},
                    data=json.dumps(data).encode() if data is not None else None)
        return json.load(client.open(request,timeout=15))

    def wait(evaluation_id):
        deadline=time.monotonic()+360
        while time.monotonic()<deadline:
            value=api("evaluations/"+evaluation_id)
            if not value["status"]["process_alive"]:
                return value
            time.sleep(.5)
        raise TimeoutError("Evaluation did not finish")

    csrf=api("connect",{"code":(PROJECT/".microduck/access-code").read_text().strip()})["csrf"]
    detail=wait(args.evaluation)
    assert detail["status"]["state"]=="completed",detail["status"]
    result=detail["result"]
    assert result["complete"] and len(result["policies"])==3
    folder=PROJECT/".microduck/evaluations"/args.evaluation
    model=json.loads((folder/"model.json").read_text())
    assert model["triangle_count"]>1000 and len(model["bodies"])>10
    assert hashlib.sha256((folder/"model.bin").read_bytes()).hexdigest()==model["binary_sha256"]
    assert "Pollen Robotics"==model["attribution"]["author"]
    records=[]
    for item in result["policies"]:
        assert len(item["episodes"])==3 and item["export"]["verified"]
        assert item["export"]["providers"]==["CPUExecutionProvider"]
        assert item["export"]["max_abs_error"]<1e-4
        assert item["export"]["observation_shape"]==[1,65] and item["export"]["action_shape"]==[1,15]
        for episode in item["episodes"]:
            trace=json.loads((folder/episode["trace_file"]).read_text())
            raw=(folder/trace["poses_file"]).read_bytes()
            assert len(raw)==trace["frame_count"]*trace["pose_stride"]*4
            assert hashlib.sha256(raw).hexdigest()==trace["poses_sha256"]
            assert trace["pose_fidelity_max_error_m"]<=1e-5
            assert trace["times"][0]==0 and trace["times"][-1]<=detail["request"]["duration_seconds"]+1e-8
            assert episode["policy_and_normalizer_unchanged"]
            if episode["fell_over"]:
                assert not episode["survived_horizon"]
            records.append(dict(checkpoint=item["checkpoint"],seed=episode["seed"],frames=trace["frame_count"],fidelity_error_m=trace["pose_fidelity_max_error_m"]))
        # The route returns only exports whose actual inference comparison passed.
        with client.open("http://127.0.0.1:8765/api/evaluations/"+args.evaluation+"/files/"+item["export"]["file"]) as response:
            assert response.status==200 and response.read(4)
    print("Real model, terminal frames, frozen policies and CPU ONNX exports passed",flush=True)
    request={"run_id":detail["request"]["run_id"],"checkpoints":[result["policies"][0]["checkpoint"]],"duration_seconds":detail["request"]["duration_seconds"],"max_seconds":300}
    repeated=api("evaluations",request)
    try:
        api("runs",{})
        raise AssertionError("Training started during evaluation")
    except urllib.error.HTTPError as exc:
        assert exc.code==400
    repeat=wait(repeated["id"])
    assert repeat["status"]["state"]=="completed",repeat["status"]
    assert repeat["result"]["profile"]["id"]==result["profile"]["id"]
    second=PROJECT/".microduck/evaluations"/repeated["id"]
    for old,new in zip(result["policies"][0]["episodes"],repeat["result"]["policies"][0]["episodes"]):
        assert old==new,"Fixed-seed evaluation changed between runs or export mode"
        old_trace=json.loads((folder/old["trace_file"]).read_text())
        new_trace=json.loads((second/new["trace_file"]).read_text())
        assert old_trace["poses_sha256"]==new_trace["poses_sha256"]
    print("Repeat evaluation and export/non-export replay matched exactly",flush=True)
    pending=api("evaluations",request)
    api(f"evaluations/{pending['id']}/stop",{})
    stopped=wait(pending["id"])
    assert stopped["status"]["state"]=="stopped" and not stopped["result"]["complete"]
    forced=api("evaluations",request)
    killed=api(f"evaluations/{forced['id']}/force",{})
    assert killed["status"]["state"]=="killed" and not killed["status"]["process_alive"]
    assert not any(item["status"]["process_alive"] for item in api("evaluations"))
    evidence=dict(all_passed=True,android_tested=False,evaluation_id=args.evaluation,
                  actual_model={"triangles":model["triangle_count"],"bodies":len(model["bodies"]),"geoms":len(model["geoms"]),"binary_bytes":(folder/"model.bin").stat().st_size},
                  profile=result["profile"],policies=result["policies"],pose_checks=records,
                  repeat_id=repeated["id"],repeat_exact=True,training_blocked_during_evaluation=True,
                  graceful_evaluation_stop=True,forced_evaluation_stop=True)
    (PROJECT/".microduck-validation/evaluation-check.json").write_text(json.dumps(evidence,indent=2)+"\n")
    print("Real evaluation integration checks passed",flush=True)


if __name__=="__main__":
    main()
