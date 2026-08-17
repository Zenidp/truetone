/**
 * The try-on catalogue.
 *
 * Colours are chosen to span the decision space rather than to look like a
 * shop: for any given face, some of these should be clearly good and some
 * clearly bad. A catalogue of eight tasteful neutrals would make the app look
 * agreeable and prove nothing.
 */

export interface Garment {
  id: string;
  name: string;
  /** The colour that actually sits under the chin — what the engine reasons about. */
  hex: string;
  category: 'upper_body';
  /** Product image sent to the Apparel VTO API. */
  image: string;
}

export const CATALOG: Garment[] = [
  {
    id: 'sage',
    name: 'Sage Crew Tee',
    hex: '#9CAF95',
    category: 'upper_body',
    image: 'garment_sage.jpg',
  },
  {
    id: 'coral',
    name: 'Coral Crew Tee',
    hex: '#FF6F5E',
    category: 'upper_body',
    image: 'garment_coral.jpg',
  },
  {
    id: 'teal',
    name: 'Deep Teal Shirt',
    hex: '#1F6F78',
    category: 'upper_body',
    image: 'garment_teal.jpg',
  },
  {
    id: 'mustard',
    name: 'Mustard Knit',
    hex: '#C9A227',
    category: 'upper_body',
    image: 'garment_mustard.jpg',
  },
  {
    id: 'ice-blue',
    name: 'Ice Blue Oxford',
    hex: '#BBD8E8',
    category: 'upper_body',
    image: 'garment_ice_blue.jpg',
  },
  {
    id: 'charcoal',
    name: 'Charcoal Tee',
    hex: '#2E3033',
    category: 'upper_body',
    image: 'garment_charcoal.jpg',
  },
  {
    id: 'plum',
    name: 'Plum Knit',
    hex: '#6B3A5B',
    category: 'upper_body',
    image: 'garment_plum.jpg',
  },
  {
    id: 'camel',
    name: 'Camel Overshirt',
    hex: '#C19A6B',
    category: 'upper_body',
    image: 'garment_camel.jpg',
  },
];

export function garmentById(id: string): Garment | undefined {
  return CATALOG.find((g) => g.id === id);
}
