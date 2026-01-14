export const getHome = async (req, res) => {
    /* #swagger.auto = false */
    /* #swagger.tags = ['Home'] */
    /* #swagger.description = 'Healthcheck' */
    const environment = process.env.NODE_ENV || 'local';
    res.send('Hello Alpha-hub Team 👋! you are in [' + environment + '] environment');
};