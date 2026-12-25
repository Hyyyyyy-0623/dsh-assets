import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply } from '../index.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'tests', 'out')
const executable = 'C:\\Users\\minor\\AppData\\Local\\Programs\\Blender Foundation\\Blender 5.2\\blender.exe'
const tools = new Map()
const ctx = {
  tools: {
    register(tool) {
      tools.set(tool.name, tool)
      return () => tools.delete(tool.name)
    },
  },
  get() {
    return undefined
  },
}

apply(ctx, {
  executable,
  defaultTimeoutSeconds: 180,
  defaultRenderTimeoutSeconds: 600,
  maxTimeoutSeconds: 1800,
  maxOutputBytes: 131072,
})

const exec = {
  signal: new AbortController().signal,
  agent: { session: { cwd: outDir } },
}

const call = async (name, args = {}) => {
  const tool = tools.get(name)
  assert.ok(tool, `missing tool: ${name}`)
  return tool.execute(args, exec)
}

const summary = (value) => ({
  ok: value.ok,
  message: value.message,
  outputFile: value.outputFile,
  engine: value.engine,
  width: value.width,
  height: value.height,
})

await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })

let guiPid = null
try {
  assert.deepEqual([...tools.keys()].sort(), ['blender_open', 'blender_render', 'blender_run', 'blender_status'])

  const status = await call('blender_status')
  assert.equal(status.ok, true, status.message)
  assert.match(status.version, /^Blender 5\.2\.6 LTS/)
  assert.equal(status.executable.toLowerCase(), executable.toLowerCase())
  console.log('STATUS', status.version, status.executable)

  const buildScript = `
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, color, metallic=0.0, roughness=0.4):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat

# A clean copper-colored header tank makes the render easy to recognize.
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1.15, location=(0, 0, 1.55))
sphere = bpy.context.active_object
sphere.name = "DSH_Copper_Orb"
bpy.ops.object.shade_smooth()
sphere.data.materials.append(material("Copper", (0.92, 0.34, 0.08), metallic=0.6, roughness=0.25))

bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
ground = bpy.context.active_object
ground.name = "DSH_Ground"
ground.data.materials.append(material("Slate", (0.045, 0.075, 0.12), metallic=0.0, roughness=0.6))

def point_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()

bpy.ops.object.light_add(type="AREA", location=(3.8, -3.6, 6.0))
key = bpy.context.active_object
key.name = "DSH_Key"
key.data.energy = 900
key.data.shape = "DISK"
key.data.size = 4.0
point_at(key, (0, 0, 1.4))

bpy.ops.object.light_add(type="AREA", location=(-3.5, 2.0, 3.5))
rim = bpy.context.active_object
rim.name = "DSH_Rim"
rim.data.energy = 650
rim.data.color = (0.35, 0.62, 1.0)
rim.data.size = 3.0
point_at(rim, (0, 0, 1.5))

bpy.ops.object.camera_add(location=(4.8, -6.4, 4.5))
cam = bpy.context.active_object
cam.name = "DSH_Camera"
cam.data.lens = 52
point_at(cam, (0, 0, 1.45))
bpy.context.scene.camera = cam

scene = bpy.context.scene
scene.render.resolution_x = 640
scene.render.resolution_y = 400
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
try:
    scene.world = bpy.data.worlds.new("DSH_World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.018, 0.026, 0.05, 1.0)
    bg.inputs[1].default_value = 0.35
except Exception as exc:
    print("world setup skipped:", exc)

RESULT = {
    "objects": [obj.name for obj in bpy.data.objects],
    "camera": scene.camera.name,
    "triangles": sum(len(obj.data.polygons) for obj in bpy.data.objects if obj.type == "MESH"),
}
print("DSH_SMOKE_SCENE_BUILT")
`

  const built = await call('blender_run', {
    script: buildScript,
    outputFile: 'smoke.blend',
    timeoutSeconds: 120,
  })
  console.log('RUN', JSON.stringify({ ok: built.ok, outputFile: built.outputFile, result: built.result, elapsed: built.elapsedSeconds }))
  assert.equal(built.ok, true, built.message)
  assert.equal((await stat(join(outDir, 'smoke.blend'))).size > 1000, true)
  assert.ok(built.result.objects.includes('DSH_Copper_Orb'))
  assert.ok(built.result.objects.includes('DSH_Camera'))

  const eevee = await call('blender_render', {
    inputFile: 'smoke.blend',
    outputFile: 'smoke-eevee.png',
    engine: 'BLENDER_EEVEE',
    width: 640,
    height: 400,
    samples: 32,
    transparent: false,
    timeoutSeconds: 180,
  })
  console.log('EEVEE', JSON.stringify(summary(eevee)))
  assert.equal(eevee.ok, true, eevee.message)
  assert.equal(eevee.width, 640)
  assert.equal(eevee.height, 400)
  assert.ok((await stat(join(outDir, 'smoke-eevee.png'))).size > 10000)

  const cycles = await call('blender_render', {
    inputFile: 'smoke.blend',
    outputFile: 'smoke-cycles.jpg',
    engine: 'CYCLES',
    frame: 1,
    width: 320,
    height: 200,
    samples: 8,
    timeoutSeconds: 240,
  })
  console.log('CYCLES', JSON.stringify(summary(cycles)))
  assert.equal(cycles.ok, true, cycles.message)
  assert.equal(cycles.width, 320)
  assert.equal(cycles.height, 200)
  assert.equal(cycles.engine, 'CYCLES')
  assert.ok((await stat(join(outDir, 'smoke-cycles.jpg'))).size > 3000)

  const edited = await call('blender_run', {
    inputFile: 'smoke.blend',
    script: `
import bpy
obj = bpy.data.objects["DSH_Copper_Orb"]
obj.name = "DSH_Edited_Orb"
obj.location.z += 0.15
existing = sorted(o.name for o in bpy.data.objects)
RESULT = {"renamed": obj.name, "objectCount": len(existing), "existing": existing}
`,
    outputFile: 'smoke-edited.blend',
  })
  console.log('EDIT', JSON.stringify({ ok: edited.ok, result: edited.result, elapsed: edited.elapsedSeconds }))
  assert.equal(edited.ok, true, edited.message)
  assert.equal(edited.result.renamed, 'DSH_Edited_Orb')
  assert.equal(edited.result.existing.includes('DSH_Camera'), true)

  const probe = await call('blender_run', {
    inputFile: 'smoke-edited.blend',
    script: `
import bpy, json
obj = bpy.data.objects["DSH_Edited_Orb"]
RESULT = {"name": obj.name, "z": round(float(obj.location.z), 3), "camera": bpy.context.scene.camera.name}
`,
  })
  console.log('REOPEN', JSON.stringify(probe.result))
  assert.equal(probe.ok, true, probe.message)
  assert.equal(probe.saved, null)
  assert.equal(probe.savedByPlugin, false)
  assert.match(probe.message, /插件没有额外另存/)
  assert.equal(probe.result.name, 'DSH_Edited_Orb')
  assert.equal(probe.result.z, 1.7)

  const jpegTransparent = await call('blender_render', {
    inputFile: 'smoke.blend',
    outputFile: 'must-not-exist.jpg',
    engine: 'BLENDER_EEVEE',
    transparent: true,
  })
  assert.equal(jpegTransparent.ok, false)
  assert.match(jpegTransparent.message, /JPEG 不支持透明背景/)
  assert.equal(existsSync(join(outDir, 'must-not-exist.jpg')), false)
  console.log('JPEG_TRANSPARENT_REJECTED')

  const failed = await call('blender_run', {
    script: 'raise ValueError("expected smoke-test error")',
  })
  assert.equal(failed.ok, false)
  assert.match(failed.message, /ValueError: expected smoke-test error/)
  assert.match(failed.message, /Traceback/)
  console.log('EXPECTED_ERROR_OK')

  const badPath = await call('blender_run', {
    script: 'print("must not run")',
    inputFile: 'missing.blend',
  })
  assert.equal(badPath.ok, false)
  assert.match(badPath.message, /不存在/)
  console.log('BAD_PATH_OK')

  const opened = await call('blender_open', { file: 'smoke-edited.blend' })
  console.log('GUI_OPEN', JSON.stringify({ ok: opened.ok, pid: opened.pid, file: opened.file }))
  assert.equal(opened.ok, true, opened.message)
  assert.ok(Number.isInteger(opened.pid) && opened.pid > 0)
  guiPid = opened.pid
  let guiAlive = false
  try {
    process.kill(guiPid, 0)
    guiAlive = true
  } catch {}
  assert.equal(guiAlive, true, 'the launched Blender GUI process should still be alive')
  process.kill(guiPid)
  guiPid = null
  console.log('GUI_CLOSED')

  const metadata = []
  for (const name of ['smoke-eevee.png', 'smoke-cycles.jpg']) {
    const data = await readFile(join(outDir, name))
    metadata.push({ name, bytes: data.length, firstBytes: [...data.subarray(0, 8)] })
  }
  console.log('IMAGES', JSON.stringify(metadata))
  console.log('SMOKE_OK')
} finally {
  // Keep test renders in tests/out for inspection; close only the GUI we launched.
  if (guiPid) {
    try {
      process.kill(guiPid)
    } catch {}
  }
}
