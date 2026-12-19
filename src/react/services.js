// Singletons shared by every page: the engine workers, sound, voice and the training store.
import { EngineService } from '../engine/engine-service.js';
import { engineStore } from '../state/engine.js';
import { settingsStore } from '../state/settings.js';
import { createTrainingStore } from '../training/store.js';
import { SoundManager } from '../ui/sound.js';
import { VoiceCoach } from '../ui/voice.js';

export const sound = new SoundManager();
export const voice = new VoiceCoach();
export const trainingStore = createTrainingStore();

export const engineService = new EngineService({
  baseUrl: `${import.meta.env.BASE_URL}engine/${typeof __ENGINE_DIR__ === 'undefined' ? 'dev' : __ENGINE_DIR__}/`,
  forceSingle: settingsStore.get().forceSingle,
  onStatus: (s) => engineStore.set({ state: s.state, label: s.label, threadsNote: s.threadsNote ?? '', variant: s.variant ?? null }),
});
