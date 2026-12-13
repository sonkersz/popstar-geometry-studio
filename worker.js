import { screen } from "./batch.js";
onmessage = ({ data }) => {
  try {
    postMessage(
      screen(data, (msg) =>
        postMessage(msg, msg.data ? [msg.data.buffer] : []),
      ),
    );
  } catch (e) {
    postMessage({ error: e.message });
  }
};
postMessage({ ready: true });
