// Fetches from the internet, also where the container's own name server does not
// answer: then the address is looked up at public name servers instead.
import { Resolver, lookup as systemLookup } from 'node:dns';
import { get } from 'node:https';

const PUBLIC_NAME_SERVERS = ['1.1.1.1', '9.9.9.9'];
const TIMEOUT_MS = 20_000; // leaves time for the second lookup

/** A lookup for node:net that asks `backup` when the system has no answer. */
export function lookupWithBackup(system, backup) {
  return (host, options, done) => system(host, options, (error, ...found) => {
    if (!error) return done(null, ...found);
    backup(host, (failed, addresses) => {
      if (failed || !addresses.length) return done(error);
      if (options.all) return done(null, addresses.map((address) => ({ address, family: 4 })));
      done(null, addresses[0], 4);
    });
  });
}

const resolver = new Resolver({ timeout: 2000, tries: 2 });
resolver.setServers(PUBLIC_NAME_SERVERS);
const lookup = lookupWithBackup(systemLookup, (host, done) => resolver.resolve4(host, done));

/** Resolves to the parsed JSON at this https address. */
export function getJson(url) {
  return new Promise((resolve, reject) => {
    const request = get(url, { lookup, signal: AbortSignal.timeout(TIMEOUT_MS) }, async (response) => {
      try {
        if (response.statusCode !== 200) {
          response.resume();
          throw new Error(`HTTP ${response.statusCode}`);
        }
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve(JSON.parse(Buffer.concat(chunks)));
      } catch (error) { reject(error); }
    });
    request.on('error', reject);
  });
}
