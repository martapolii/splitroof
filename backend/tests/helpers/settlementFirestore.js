// Transactions run one at a time, with writes published together only on success.
module.exports = function settlementFirestore() {
  const docs = {};
  let tail = Promise.resolve();
  return {
    docs,
    collection(name) {
      return {
        doc(id) {
          const key = `${name}/${id}`;
          return {
            key, id,
            async get() {
              const data = docs[key];
              return { exists: data !== undefined, id, data: () => data };
            },
          };
        },
        where(field, _operator, value) {
          return {
            async get() {
              const found = Object.entries(docs)
                .filter(([key, data]) => key.startsWith(name + "/") && data[field] === value)
                .map(([key, data]) => ({ id: key.slice(name.length + 1), data: () => data }));
              return { empty: !found.length, docs: found };
            },
          };
        },
      };
    },
    runTransaction(callback) {
      const run = tail.then(async () => {
        const writes = {};
        const result = await callback({
          get(target) {
            if (Object.keys(writes).length) throw new Error("Transaction reads must precede writes");
            return target.get();
          },
          set(ref, data) { writes[ref.key] = { ...data }; },
          update(ref, data) { writes[ref.key] = { ...docs[ref.key], ...data }; },
        });
        Object.assign(docs, writes);
        return result;
      });
      tail = run.catch(() => {});
      return run;
    },
  };
};
