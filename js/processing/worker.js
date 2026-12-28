import { runTask } from './tasks.js';

self.onmessage = ({ data }) => {
  const { id, type, args } = data;
  try {
    const { result, transfer } = runTask(type, args);
    self.postMessage({ id, result }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};

self.postMessage({ ready: true });
