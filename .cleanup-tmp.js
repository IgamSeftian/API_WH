const { pool } = require('./src/db');

pool.query('DELETE FROM `Container_Active` WHERE `ContainerNo` = ?', ['TESTCNT0001'])
  .then(([result]) => {
    console.log('deleted', result.affectedRows);
    return pool.end();
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
