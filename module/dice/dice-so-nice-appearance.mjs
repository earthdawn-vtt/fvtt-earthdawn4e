const PATTERNS = {
  marble:  "marble.png",
  granite: "granite.png",
  wood:    "wood.png"
};
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Add the material settings for the engraved STL models to their Dice So Nice system.
 * @param {object} system  The Dice So Nice system for the engraved presets.
 * @param {object} three  The Three.js exports supplied by Dice So Nice.
 * @param {string} assetPath  The system directory containing the dice assets.
 */
export function configureEngravedDice( system, { TextureLoader, SRGBColorSpace }, assetPath ) {
  const localize = key => game.i18n.localize( key );
  const loader = new TextureLoader();
  const textures = new Map();

  system.addSettingColor( {
    id: "bodyColor", name: localize( "ED.DiceSoNice.BodyColor" ), defaultValue: "#d7c09b"
  } );
  system.addSettingColor( {
    id: "engravingColor", name: localize( "ED.DiceSoNice.EngravingColor" ), defaultValue: "#221812"
  } );
  system.addSettingSelect( {
    id:           "surfacePattern",
    name:         localize( "ED.DiceSoNice.SurfacePattern" ),
    defaultValue: "plain",
    options:      {
      plain:   localize( "ED.DiceSoNice.Plain" ),
      marble:  localize( "ED.DiceSoNice.Marble" ),
      granite: localize( "ED.DiceSoNice.Granite" ),
      wood:    localize( "ED.DiceSoNice.Wood" ),
      custom:  localize( "ED.DiceSoNice.Custom" )
    }
  } );
  system.addSettingString( {
    id: "surfaceImage", name: localize( "ED.DiceSoNice.SurfaceImage" ), defaultValue: ""
  } );

  system.registerProcessMaterialCallback( async ( _type, material, appearance ) => {
    const settings = appearance.systemSettings ?? {};
    if ( material.name === "Dark engraved ink" ) {
      if ( HEX_COLOR.test( settings.engravingColor ) ) material.color.set( settings.engravingColor );
      return;
    }
    if ( material.name !== "Antique ivory" ) return;
    if ( HEX_COLOR.test( settings.bodyColor ) ) material.color.set( settings.bodyColor );

    let url = "";
    if ( settings.surfacePattern === "custom" ) {
      url = typeof settings.surfaceImage === "string" ? settings.surfaceImage.trim() : "";
    } else if ( Object.hasOwn( PATTERNS, settings.surfacePattern ) ) {
      url = foundry.utils.getRoute( `${assetPath}/textures/${PATTERNS[ settings.surfacePattern ]}` );
    }
    if ( !url ) return;

    if ( !textures.has( url ) ) textures.set( url, loader.loadAsync( url ) );

    try {
      material.map = await textures.get( url );
      material.map.colorSpace = SRGBColorSpace;
      material.map.flipY = false;
      material.map.needsUpdate = true;
      material.needsUpdate = true;
    } catch ( error ) {
      if ( textures.delete( url ) ) console.warn( "ed4e | Could not load the dice surface texture.", error );
    }
  } );
}
