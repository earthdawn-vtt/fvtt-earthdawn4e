// cspell:ignore lerp
const VERTEX_COUNTS = { d4: 4, d6: 8, d8: 6, d10: 12, d12: 20, d20: 12 };
// Keep the original trim UVs narrow enough that they do not form broad texture strips.
const BEVEL_SCALE = 1.45;
const rounded = new WeakMap();

/**
 * Recover the six dice types' large face planes from the authored mesh.
 * @param {Vector3[]} points  Authored coordinates.
 * @param {ArrayLike<number>} indices  Triangle vertex indices.
 * @param {number} radius  Original mesh radius.
 * @returns {object[]} The distinct supporting planes.
 */
function facePlanes( points, indices, radius ) {
  const triangles = [];
  for ( let i = 0; i < indices.length; i += 3 ) {
    const a = points[indices[i]]; const b = points[indices[i + 1]]; const c = points[indices[i + 2]];
    const normal = b.clone().sub( a ).cross( c.clone().sub( a ) );
    const area = normal.length();
    if ( !area ) continue;
    normal.divideScalar( area );
    triangles.push( { normal, area, offset: normal.dot( a ) } );
  }

  triangles.sort( ( a, b ) => b.area - a.area );
  const minimumArea = triangles[0]?.area * 0.095;
  const planes = [];
  for ( const face of triangles ) {
    if ( face.area < minimumArea ) break;
    const duplicate = planes.some( plane =>
      plane.normal.dot( face.normal ) > 0.9997 && Math.abs( plane.offset - face.offset ) < radius * 0.007
    );
    if ( !duplicate ) planes.push( face );
  }
  return planes;
}

/**
 * Find the sharp vertices where three supporting planes intersect.
 * @param {object[]} planes  The distinct supporting planes.
 * @param {number} radius  Original mesh radius.
 * @returns {Vector3[]} The unrounded vertices of the die.
 */
function sharpCorners( planes, radius ) {
  const corners = [];
  for ( let i = 0; i < planes.length; i++ ) {
    for ( let j = i + 1; j < planes.length; j++ ) {
      for ( let k = j + 1; k < planes.length; k++ ) {
        const a = planes[i]; const b = planes[j]; const c = planes[k];
        const cross = b.normal.clone().cross( c.normal );
        const determinant = a.normal.dot( cross );
        if ( Math.abs( determinant ) < 0.01 ) continue;
        const point = cross.multiplyScalar( a.offset )
          .addScaledVector( c.normal.clone().cross( a.normal ), b.offset )
          .addScaledVector( a.normal.clone().cross( b.normal ), c.offset )
          .divideScalar( determinant );
        if ( planes.some( plane => plane.normal.dot( point ) > plane.offset + radius * 0.008 ) ) continue;
        if ( corners.every( corner => corner.distanceTo( point ) > radius * 0.012 ) ) corners.push( point );
      }
    }
  }
  return corners;
}

/**
 * Interpolate all render attributes along an edge, including the face's UV coordinates.
 * @param {object} a  Starting vertex.
 * @param {object} b  Ending vertex.
 * @param {number} t  Fraction of the edge.
 * @returns {object} New vertex on the edge.
 */
function between( a, b, t ) {
  return {
    point:  a.point.clone().lerp( b.point, t ),
    values: a.values.map( ( values, attribute ) =>
      values.map( ( value, component ) => value + t * ( b.values[attribute][component] - value ) )
    )
  };
}

/**
 * Split a polygon at the boundary of one rounded corner.
 * @param {object[]} polygon  Die surface polygon.
 * @param {object} corner  Plane at the limit of the corner.
 * @returns {object[][]} Corner patch and untouched remainder.
 */
function splitCorner( polygon, { axis, limit } ) {
  const close = []; const rest = [];
  for ( const [ index, a ] of polygon.entries() ) {
    const b = polygon[( index + 1 ) % polygon.length];
    const start = a.point.dot( axis ) - limit; const end = b.point.dot( axis ) - limit;
    ( start > 0 ? close : rest ).push( a );
    if ( ( start > 0 ) !== ( end > 0 ) ) {
      const cut = between( a, b, start / ( start - end ) );
      close.push( cut );
      rest.push( cut );
    }
  }
  return [ close, rest ];
}

/**
 * Round the small patches around the sharp tips of a die.
 * @param {object} geometry  The beveled die with its native face attributes.
 * @param {Vector3[]} tips  The corresponding unrounded corner points.
 * @param {number} radius  Original mesh radius.
 * @param {Function} Vector3  The vector class used by the Dice So Nice mesh.
 */
function roundTips( geometry, tips, radius, Vector3 ) {
  if ( geometry.groups.length ) return;

  const attributes = Object.entries( geometry.attributes );
  const points = geometry.getAttribute( "position" );
  const vertices = [];
  for ( let index = 0; index < points.count; index++ ) {
    vertices.push( {
      point:  new Vector3().fromBufferAttribute( points, index ),
      values: attributes.map( ( [ , attribute ] ) => {
        const offset = index * attribute.itemSize;
        return Array.from( attribute.array.subarray( offset, offset + attribute.itemSize ) );
      } )
    } );
  }

  const reach = 0.13 * radius; const inset = 0.034 * radius;
  const corners = tips.map( tip => ( { axis: tip.clone().normalize(), limit: tip.length() - reach } ) );
  const output = attributes.map( () => [] );
  const emit = ( vertex, corner ) => {
    const position = vertex.point.clone();
    const weight = corner ? Math.min( 1, Math.max( 0, ( position.dot( corner.axis ) - corner.limit ) / reach ) ) : 0;
    if ( weight ) position.addScaledVector( corner.axis, -inset * weight ** 3 );
    for ( const [ index, [ name ] ] of attributes.entries() ) {
      const values = vertex.values[index];
      if ( name === "position" ) {
        output[index].push( position.x, position.y, position.z );
      } else if ( name === "normal" && weight ) {
        const normal = new Vector3( ...values );
        const gradient = 1 - 3 * inset * weight ** 2 / reach;
        normal.addScaledVector( corner.axis, normal.dot( corner.axis ) * ( 1 / gradient - 1 ) ).normalize();
        output[index].push( normal.x, normal.y, normal.z );
      } else {
        output[index].push( ...values );
      }
    }
  };

  const cornerTriangle = ( a, b, c, corner ) => {
    // Subdivide only the clipped corner patches; the crease farther along the edge stays in place.
    const steps = 4;
    const rows = Array.from( { length: steps + 1 }, ( _, row ) => {
      const first = between( a, b, row / steps ); const last = between( a, c, row / steps );
      return row === 0 ? [ a ] : Array.from( { length: row + 1 }, ( _, col ) => between( first, last, col / row ) );
    } );
    for ( let row = 1; row <= steps; row++ ) {
      for ( let column = 0; column < row; column++ ) {
        emit( rows[row - 1][column], corner );
        emit( rows[row][column], corner );
        emit( rows[row][column + 1], corner );
        if ( column + 1 < row ) {
          emit( rows[row - 1][column], corner );
          emit( rows[row][column + 1], corner );
          emit( rows[row - 1][column + 1], corner );
        }
      }
    }
  };

  const indices = geometry.index.array;
  for ( let i = 0; i < indices.length; i += 3 ) {
    let remaining = [ vertices[indices[i]], vertices[indices[i + 1]], vertices[indices[i + 2]] ];
    for ( const corner of corners ) {
      if ( !remaining.some( vertex => vertex.point.dot( corner.axis ) > corner.limit ) ) continue;
      const [ patch, rest ] = splitCorner( remaining, corner );
      for ( let j = 1; j < patch.length - 1; j++ ) cornerTriangle( patch[0], patch[j], patch[j + 1], corner );
      remaining = rest;
    }
    for ( let j = 1; j < remaining.length - 1; j++ ) {
      emit( remaining[0] );
      emit( remaining[j] );
      emit( remaining[j + 1] );
    }
  }

  geometry.setIndex( null );
  for ( const [ index, [ name, attribute ] ] of attributes.entries() ) {
    geometry.setAttribute( name, new attribute.constructor(
      new attribute.array.constructor( output[index] ), attribute.itemSize, attribute.normalized
    ) );
  }
}

/**
 * Widen the existing bevel around each sharp corner while retaining the main face planes and UVs.
 * @param {object} geometry  An indexed, native Three.js die geometry.
 * @param {string} type  The die type.
 * @param {Function} Vector3  The vector class used by the Dice So Nice mesh.
 * @returns {object} Cloned geometry with a wider bevel, or the source if its topology is unknown.
 */
function widenBevel( geometry, type, Vector3 ) {
  const position = geometry.getAttribute( "position" );
  const indices = geometry.index?.array;
  if ( !position || !indices ) return geometry;
  const points = [];
  for ( let i = 0; i < position.count; i++ ) points.push( new Vector3().fromBufferAttribute( position, i ) );
  const radius = Math.max( ...points.map( point => point.length() ) );
  const planes = facePlanes( points, indices, radius );
  if ( planes.length !== Number( type.slice( 1 ) ) ) return geometry;
  const corners = sharpCorners( planes, radius );
  if ( corners.length !== VERTEX_COUNTS[type] ) return geometry;

  const result = geometry.clone();
  const resultPosition = result.getAttribute( "position" );
  for ( const [ index, point ] of points.entries() ) {
    const corner = corners.reduce( ( closest, candidate ) =>
      point.distanceToSquared( candidate ) < point.distanceToSquared( closest ) ? candidate : closest
    );
    point.sub( corner ).multiplyScalar( BEVEL_SCALE ).add( corner );
    resultPosition.setXYZ( index, point.x, point.y, point.z );
  }
  roundTips( result, corners, radius, Vector3 );
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

/**
 * Use the wider bevel only for Earthdawn Dice meshes, in previews and on the board.
 * @param {object} factory  The Dice So Nice dice factory.
 * @param {string} systemId  The base ID for the system's dice presets.
 */
export function roundDiceEdges( factory, systemId ) {
  const create = factory?.create;
  if ( typeof create !== "function" ) return;

  /**
   * Create a die with its normal material and apply the rounded geometry when appropriate.
   * @param {...*} args  The native dice creation arguments.
   * @returns {Promise<object>} The created die mesh.
   */
  factory.create = async function( ...args ) {
    const mesh = await create.apply( this, args );
    const [ , type, appearance ] = args;
    const system = appearance?.system;
    if ( !mesh?.isMesh || !Object.hasOwn( VERTEX_COUNTS, type ) ) return mesh;
    if ( system !== systemId && !system?.startsWith( `${systemId}-depth-` ) ) return mesh;
    const geometry = mesh.geometry;
    if ( !rounded.has( geometry ) ) {
      const result = widenBevel( geometry, type, mesh.position.constructor );
      rounded.set( geometry, result );
      if ( result !== geometry ) {
        const release = () => {
          geometry.removeEventListener( "dispose", release );
          rounded.delete( geometry );
          result.dispose();
        };
        geometry.addEventListener( "dispose", release );
      }
    }
    mesh.geometry = rounded.get( geometry );
    return mesh;
  };
}
