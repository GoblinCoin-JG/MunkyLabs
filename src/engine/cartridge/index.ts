import { cartridgePage } from './page'
import { asset } from '../../assets'
import type { Cartridge } from './guide'
export { mountCartridge } from './controller'
export type { Cartridge, CartridgeStatus, CartridgeController, CartridgeScene, SceneObject, Vec3 } from './guide'
export { cartridgeGuide, cartridgeSource } from './guide'
export { pickObject } from './scene'
export { demoCartridge } from './demo'

// The source of a cartridge is data. It only ever becomes executable inside
// the isolated QuickJS guest. HTML and the browser script both stay fixed.
export async function cartridgeHTML(
  cartridge: Cartridge,
  look?: import('../presentation').PlayerLook,
): Promise<string> {
  const response = await fetch(asset('/cartridge.js'))
  if (!response.ok || response.headers.get('content-type')?.includes('text/html'))
    throw Error('Unable to load the cartridge player. Run the project build first.')
  return cartridgePage(cartridge, await response.text(), look)
}
