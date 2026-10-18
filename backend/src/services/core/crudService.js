const { randomUUID } = require('node:crypto');
const { validate, notFound, filterText } = require('./validation');

// A write, its DTO projection and any retries use one checked-out client.
function createCrudService({
  db,
  repository,
  present,
  stored = present,
  schema,
  storedSchema = {},
  required,
  beforeUpdate,
  presentWrite = async (client, value) => value,
}) {
  const write = fn =>
    db.withTransaction(fn, { isolation: 'SERIALIZABLE', retries: 2 });

  async function getRow(client, id) {
    filterText(id, 'id');
    const row = await repository.get(client, id);
    if (!row) throw notFound();
    return row;
  }
  async function createRow(client, inputWithId) {
    const input = validate(inputWithId, schema, required, {
      stored: true,
      storedSchema,
    });
    return repository.create(client, input);
  }

  return {
    list: async () => (await repository.list(db)).map(present),
    get: async id => present(await getRow(db, id)),
    create: input => {
      const valid = validate(input, schema, required);
      const id = randomUUID();
      return write(async client =>
        presentWrite(
          client,
          present(await createRow(client, { ...valid, id })),
        ),
      );
    },
    update: (id, patch) => {
      filterText(id, 'id');
      const valid = validate(patch, schema, required, { partial: true });
      return write(async client => {
        const current = await getRow(client, id);
        if (beforeUpdate) beforeUpdate(stored(current), valid);
        const row = await repository.update(client, id, valid);
        if (!row) throw notFound();
        return presentWrite(client, present(row));
      });
    },
    remove: id => {
      filterText(id, 'id');
      return write(async client => {
        if (!(await repository.remove(client, id))) throw notFound();
        return { deleted: true };
      });
    },
    // XML supplies its own transaction. These methods never open one.
    createInTransaction: async (client, inputWithId) =>
      stored(await createRow(client, inputWithId)),
    getStoredInTransaction: async (client, id) =>
      stored(await getRow(client, id)),
  };
}
module.exports = { createCrudService };
