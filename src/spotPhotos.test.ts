import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createActions } from './actions';
import { TrickDB } from './db';
import { live } from './session';
import { fitSize, photoFilename, spotShareText } from './spotPhotos';

describe('photos de spots', () => {
  it('réduit le plus grand côté sans jamais agrandir', () => {
    expect(fitSize(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3024, 4032, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitSize(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it('donne des noms de fichier lisibles', () => {
    expect(photoFilename('Le Bowl de Bercy', 0)).toBe('le-bowl-de-bercy-1.jpg');
    expect(photoFilename('Élysée !', 2)).toBe('elysee-3.jpg');
    expect(photoFilename('???', 0)).toBe('spot-1.jpg');
  });

  it('joint le nom et la note au partage', () => {
    expect(spotShareText({ name: 'Bercy', note: '  Sol lisse  ' })).toContain('Bercy');
    expect(spotShareText({ name: 'Bercy', note: '  Sol lisse  ' })).toMatch(/\n\nSol lisse$/);
    expect(spotShareText({ name: 'Bercy' })).not.toContain('\n');
  });

  it('ajoute des photos et les supprime avec le spot', async () => {
    const db = new TrickDB('spot-photos');
    const actions = createActions(db, live);
    const a = await actions.addSpot('Bercy');
    const b = await actions.addSpot('Dalle');
    const photo = { blob: new Blob(['x'], { type: 'image/jpeg' }), width: 10, height: 10 };
    await actions.addSpotPhotos(a, [photo, photo]);
    await actions.addSpotPhotos(b, [photo]);
    expect(await db.spotPhotos.where('spotId').equals(a).count()).toBe(2);

    await actions.deleteSpot(a);
    expect(await db.spotPhotos.where('spotId').equals(a).count()).toBe(0);
    expect(await db.spotPhotos.where('spotId').equals(b).count()).toBe(1);
  });
});
