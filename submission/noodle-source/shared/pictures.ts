// Limits for reading pictures of pages (scanned notes, photos of papers, and the diagrams in a PDF), shared by the
// browser, which draws each page and shrinks it to fit, and the server, which refuses anything bigger since it cannot
// trust that the browser did.

/** The longest a picture's data URL may be, in characters. About 300 KB of image. */
export const PICTURE_CHARS = 420_000
/** How many pages one request reads. More would risk running out the time the server has to answer. */
export const PICTURES_PER_REQUEST = 3
/** The most one picture request may weigh: its pictures and a little text. */
export const PICTURES_BODY_CHARS = PICTURE_CHARS * PICTURES_PER_REQUEST + 60_000
/** The most pages of one file that are read as pictures. The rest keep the text already read from them. */
export const MAX_PICTURE_PAGES = 30
/** The most of a page's already-known text sent with its picture, so the AI writes only what the text lacks. */
export const KNOWN_TEXT_CHARS = 1_500

const DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/

/** Is this a picture a request may carry? Pictures are always sent as JPEG. */
export function isPicture(value: unknown): value is string {
  return typeof value === 'string' && value.length <= PICTURE_CHARS && DATA_URL.test(value)
}

export interface ReadPicturesRequest {
  /** One entry for each page, in the order the pictures are attached. */
  pictures: { page: number; image: string; known: string }[]
}

export interface ReadPicturesResponse {
  /** What the pictures show that the known text did not, for each page. Empty for a page with nothing more to add. */
  pages: { page: number; text: string }[]
  provider: string
}
