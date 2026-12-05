const tintedSymbols = new WeakMap();
const OUTLINE_OFFSETS = [ [ -3, 0 ], [ 3, 0 ], [ 0, -3 ], [ 0, 3 ], [ -2, -2 ], [ 2, -2 ], [ -2, 2 ], [ 2, 2 ] ];

/**
 * Make a reusable label from the alpha channel of the original symbol.
 * @param {HTMLImageElement} image  The loaded symbol.
 * @param {string} color  The resolved Dice So Nice label color.
 * @returns {HTMLCanvasElement} The tinted symbol with a contrasting edge.
 */
function tintSymbol( image, color ) {
  const cached = tintedSymbols.get( image );
  if ( cached?.color === color ) return cached.canvas;

  const canvas = cached?.canvas ?? document.createElement( "canvas" );
  const fill = cached?.fill ?? document.createElement( "canvas" );
  canvas.width = fill.width = image.naturalWidth;
  canvas.height = fill.height = image.naturalHeight;

  const context = canvas.getContext( "2d" );
  const face = fill.getContext( "2d" );
  face.fillStyle = color;
  face.fillRect( 0, 0, 1, 1 );
  const [ red, green, blue ] = face.getImageData( 0, 0, 1, 1 ).data;
  face.clearRect( 0, 0, 1, 1 );
  face.drawImage( image, 0, 0 );
  face.globalCompositeOperation = "source-in";
  face.fillRect( 0, 0, fill.width, fill.height );

  for ( const [ dx, dy ] of OUTLINE_OFFSETS ) context.drawImage( image, dx, dy );
  context.globalCompositeOperation = "source-in";
  context.fillStyle = red * 0.21 + green * 0.72 + blue * 0.07 > 128 ? "#161616" : "#f7f7f7";
  context.fillRect( 0, 0, canvas.width, canvas.height );
  context.globalCompositeOperation = "source-over";
  context.drawImage( fill, 0, 0 );

  tintedSymbols.set( image, { color, canvas, fill } );
  return canvas;
}

/**
 * Use the resolved label color at the point where Dice So Nice draws an Earthdawn symbol.
 * The W4 draws image labels directly, so the theme's image tint setting cannot cover it.
 * @param {object} factory  The Dice So Nice dice factory.
 * @param {string} symbolPath  The URL path of the system's symbol images.
 */
export function tintDiceSymbols( factory, symbolPath ) {
  const drawFace = factory?.createTextMaterial;
  if ( typeof drawFace !== "function" ) return;

  /**
   * Draw a face with the original Dice So Nice options and the tinted symbol.
   * @param {...*} args  The native face drawing arguments.
   * @returns {*} The native face drawing result.
   */
  factory.createTextMaterial = function( ...args ) {
    const [ context ] = args;
    const [ labels, , index, , appearance ] = args.slice( 7 );
    const face = labels?.[index];
    const label = ( Array.isArray( face ) ? face : [ face ] ).find( entry => {
      const source = entry?.source;
      const url = source?.currentSrc || source?.src;
      return url && source.naturalWidth && url.includes( `/${symbolPath}/` );
    } );
    if ( !label || !appearance?.foreground ) return drawFace.apply( this, args );

    // Replace only this image on the color canvas. The bump and emissive
    // canvases, other labels and the selected theme remain under Dice So Nice control.
    const image = label.source;
    const tinted = tintSymbol( image, appearance.foreground );
    const drawImage = context.drawImage;
    const descriptor = Object.getOwnPropertyDescriptor( context, "drawImage" );
    context.drawImage = ( source, ...rectangle ) => drawImage.call(
      context, source === image ? tinted : source, ...rectangle
    );
    args[11] = { ...appearance, labelComposite: "source-over" };
    try {
      return drawFace.apply( this, args );
    } finally {
      if ( descriptor ) Object.defineProperty( context, "drawImage", descriptor );
      else delete context.drawImage;
    }
  };
}
