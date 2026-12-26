// Generates every PNG/ICO asset from resources/icon.svg so the icon has one source of truth.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pngToIco from 'png-to-ico'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const svg = await readFile(join(root, 'resources', 'icon.svg'))

async function renderPng(size) {
  return sharp(svg, { density: 300 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer()
}

async function writeIco(target, sizes) {
  const scratch = join(root, 'tmp', 'icons')
  await mkdir(scratch, { recursive: true })
  const paths = sizes.map((size) => join(scratch, `${size}.png`))
  await Promise.all(
    paths.map(async (filePath, index) => writeFile(filePath, await renderPng(sizes[index]))),
  )
  const ico = await pngToIco(paths)
  await writeFile(target, ico)
}

await mkdir(join(root, 'build'), { recursive: true })
await mkdir(join(root, 'resources'), { recursive: true })

const large = await renderPng(512)
await writeFile(join(root, 'build', 'icon.png'), large)
await writeFile(join(root, 'resources', 'icon.png'), large)

const trayPng = await renderPng(32)
await writeFile(join(root, 'resources', 'tray.png'), trayPng)

const appSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
await writeIco(join(root, 'build', 'icon.ico'), appSizes)
await writeIco(join(root, 'resources', 'icon.ico'), appSizes)
await writeIco(join(root, 'resources', 'tray.ico'), [16, 20, 24, 32, 40, 48])

await rm(join(root, 'tmp', 'icons'), { recursive: true, force: true })
console.log(
  'Icons generated: build/icon.{png,ico}, resources/icon.{png,ico}, resources/tray.{png,ico}',
)
