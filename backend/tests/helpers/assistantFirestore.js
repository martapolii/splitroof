// A small fake Firestore for the assistant tests, like the one in assistantApi.test.js.
// Documents live in a plain object keyed "collection/id", for example "expenses/e1".
// Every write is also kept in writes, so a test can check the assistant saved nothing.
//   jest.mock("../src/config/firebase", () => require("./helpers/assistantFirestore")());
module.exports = function assistantFirestore() {
  const docs = {};
  const writes = [];
  let nextId = 1;

  function docRef(name, id = `auto${nextId++}`) {
    const key = `${name}/${id}`;
    return {
      key,
      id,
      async get() {
        const data = docs[key];
        return { exists: data !== undefined, id, data: () => data };
      },
      async set(data) {
        writes.push({ op: "set", key, data });
        docs[key] = { ...data };
      },
      async update(data) {
        writes.push({ op: "update", key, data });
        docs[key] = { ...docs[key], ...data };
      },
      async delete() {
        writes.push({ op: "delete", key });
        delete docs[key];
      },
    };
  }

  return {
    docs,
    writes,
    reset() {
      Object.keys(docs).forEach((key) => delete docs[key]);
      writes.length = 0;
    },
    collection(name) {
      return {
        doc(id) {
          return docRef(name, id);
        },
        async add(data) {
          const ref = docRef(name);
          await ref.set(data);
          return ref;
        },
        where(field, _op, value) {
          return {
            async get() {
              const found = Object.entries(docs)
                .filter(([key, data]) => key.startsWith(`${name}/`) && data[field] === value)
                .map(([key, data]) => ({ id: key.slice(name.length + 1), data: () => data }));
              return { empty: found.length === 0, docs: found };
            },
          };
        },
      };
    },
    async runTransaction(callback) {
      return callback({
        get: (ref) => ref.get(),
        set: (ref, data) => ref.set(data),
        update: (ref, data) => ref.update(data),
        delete: (ref) => ref.delete(),
      });
    },
  };
};
