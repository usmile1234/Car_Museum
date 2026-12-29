import fs from 'node:fs';
import path from 'node:path';

export class Store {
  constructor(dataDir) {
    this.dataDir = path.resolve(dataDir);
    this.photoDir = path.join(this.dataDir, 'photos');
    fs.mkdirSync(this.photoDir, { recursive: true });
    this.file = path.join(this.dataDir, 'museum.json');
    this.data = fs.existsSync(this.file)
      ? JSON.parse(fs.readFileSync(this.file, 'utf8'))
      : { sessions: {}, drafts: {}, cars: {} };
  }

  save() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  writePhoto(photo, buffer) {
    fs.writeFileSync(this.photoPath(photo), buffer);
  }

  photoPath(photo) {
    return path.join(this.photoDir, `${photo.id}.${photo.ext}`);
  }

  readPhoto(photo) {
    return fs.readFileSync(this.photoPath(photo));
  }

  removePhotos(photos) {
    for (const photo of photos) fs.rmSync(this.photoPath(photo), { force: true });
  }
}
