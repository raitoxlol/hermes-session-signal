// Maps the SDK specifier the Desktop host injects at runtime to a local fake,
// so the shipped plugin file can be imported unchanged under Node.
import { register } from 'node:module'

register('./loader.mjs', import.meta.url)
