from app.modules.accounts import repository as accounts


async def list_pending() -> list[dict]:

    return await accounts.list_pending()
