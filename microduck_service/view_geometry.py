"""Serialize the actual compiled MuJoCo model and real-state forward kinematics."""
import hashlib
from pathlib import Path

from .common import SOURCE_COMMIT, write_json

ATTRIBUTION = dict(author="Pollen Robotics", source="https://github.com/pollen-robotics/microduck_rl",
                   commit=SOURCE_COMMIT, license="CC BY-NC-SA 4.0 (STL-derived geometry)",
                   license_url="https://creativecommons.org/licenses/by-nc-sa/4.0/",
                   modifications="MuJoCo-compiled coordinates serialized as float32/uint32; no decimation. Physics unchanged.")


def write_binary(path, raw):
    path = Path(path)
    temporary = path.with_suffix(path.suffix+".tmp")
    temporary.write_bytes(raw)
    temporary.replace(path)
    return hashlib.sha256(raw).hexdigest()


def export_model(model, folder):
    import mujoco
    import numpy as np
    geoms = []
    body_ids = set()
    mesh_ids = set()
    for i in range(model.ngeom):
        body = int(model.geom_bodyid[i])
        name = model.body(body).name
        kind = int(model.geom_type[i])
        robot = name.startswith("robot/")
        ground = kind == int(mujoco.mjtGeom.mjGEOM_PLANE)
        if not ground and (not robot or int(model.geom_group[i]) > 2):
            continue
        mesh = int(model.geom_dataid[i]) if kind == int(mujoco.mjtGeom.mjGEOM_MESH) else None
        if mesh is not None:
            mesh_ids.add(mesh)
        material = int(model.geom_matid[i])
        rgba = model.mat_rgba[material] if material >= 0 else model.geom_rgba[i]
        body_ids.add(body)
        geoms.append(dict(id=i, body_id=body, type=kind, mesh_id=mesh,
                          position=model.geom_pos[i].tolist(), quaternion_wxyz=model.geom_quat[i].tolist(),
                          size=model.geom_size[i].tolist(), rgba=rgba.tolist()))
    if not any(item["mesh_id"] is not None for item in geoms):
        raise RuntimeError("Official robot visual meshes were not found in the compiled model")
    raw = bytearray()
    meshes = []
    for mesh in sorted(mesh_ids):
        va, vn = int(model.mesh_vertadr[mesh]), int(model.mesh_vertnum[mesh])
        fa, fn = int(model.mesh_faceadr[mesh]), int(model.mesh_facenum[mesh])
        vertices = np.asarray(model.mesh_vert[va:va+vn], dtype="<f4")
        faces = np.asarray(model.mesh_face[fa:fa+fn], dtype="<u4")
        if faces.size and int(faces.max()) >= vn:
            raise RuntimeError("Unexpected MuJoCo mesh index layout")
        vertex_offset = len(raw)
        raw.extend(vertices.tobytes())
        face_offset = len(raw)
        raw.extend(faces.tobytes())
        meshes.append(dict(id=mesh, vertex_offset=vertex_offset, vertex_count=vn,
                           face_offset=face_offset, face_count=fn))
    ids = sorted(body_ids)
    manifest = dict(format="mujoco-visual-v1", attribution=ATTRIBUTION, units="metres; world Z up; quaternion wxyz",
                    bodies=[dict(id=i, name=model.body(i).name) for i in ids], geoms=geoms, meshes=meshes,
                    binary="model.bin", binary_sha256=write_binary(Path(folder)/"model.bin", bytes(raw)),
                    vertex_dtype="float32 little-endian", index_dtype="uint32 little-endian",
                    triangle_count=sum(x["face_count"] for x in meshes))
    write_json(Path(folder)/"model.json", manifest)
    return manifest


def snapshot(env, native, body_ids):
    import mujoco
    import numpy as np
    qpos = env.sim.data.qpos[0].detach().cpu().numpy().copy()
    if not np.isfinite(qpos).all():
        raise RuntimeError("Non-finite physical qpos; no fabricated viewer frame was saved")
    native.qpos[:] = qpos
    mujoco.mj_forward(env.sim.mj_model, native)
    poses = np.concatenate((native.xpos[body_ids], native.xquat[body_ids]), axis=1).astype("<f4")
    actual = env.sim.data.xpos[0].detach().cpu().numpy()[body_ids]
    error = float(np.max(np.abs(poses[:, :3]-actual)))
    if error > 1e-5:
        raise RuntimeError(f"Viewer kinematics mismatch with actual MuJoCo Warp state: {error}")
    return poses, qpos.tolist(), error
