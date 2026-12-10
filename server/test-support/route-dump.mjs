import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const express = createRequire(import.meta.url)('express');
const dumpFile = process.env.ROUTE_DUMP_FILE;
const originalRaw = express.raw;

express.raw = (...args) => {
  const middleware = originalRaw(...args);
  middleware.multipart = args[0]?.type === 'multipart/form-data';
  return middleware;
};

function mountPrefix(layer) {
  if (layer.keys.length) throw new Error(`Montagem com parâmetro não suportada: ${layer.regexp}`);
  return layer.regexp.source.replace(/^\^/, '').replace('\\/?(?=\\/|$)', '').replace(/\\\//g, '/');
}

function collect(stack, prefix, routes) {
  for (const layer of stack) {
    if (layer.route) {
      const methods = Object.keys(layer.route.methods).map((method) => method === '_all' ? 'all' : method);
      const multipart = layer.route.stack.some((handler) => handler.handle.multipart === true);
      for (const method of methods) routes.push({ method: method.toUpperCase(), path: prefix + layer.route.path, multipart });
    } else if (layer.name === 'router') {
      collect(layer.handle.stack, prefix + mountPrefix(layer), routes);
    }
  }
  return routes;
}

if (dumpFile) {
  const listen = express.application.listen;
  express.application.listen = function (...args) {
    writeFileSync(dumpFile, JSON.stringify(collect(this._router.stack, '', [])));
    return listen.apply(this, args);
  };
}
