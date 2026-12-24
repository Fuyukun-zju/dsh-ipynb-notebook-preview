/**
 * dsh-ipynb-preview — Host half.
 *
 * The renderer is entirely client-side: the built-in document preview service
 * already reads text files for its registered renderers. This host plugin only
 * holds the Loader row so the bundle's client module is served to the page.
 */
export const name = 'ipynb-preview'

export function apply() {}
