exports.getAll = async (req, res) => {
  const result = await req.app.locals.db.query(
    'SELECT code,name FROM core.operation_types ORDER BY code',
  );
  return res.json(result.rows);
};
