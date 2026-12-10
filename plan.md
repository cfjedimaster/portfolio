I want to create a portfolio for my projects. Currently I have a "Stuff" page (https://www.raymondcamden.com/stuff) that lists out my simple games, web pages, and software. I'd like to replace this with a microsite (portfolio.raymondcamden.com) where each item has a name, link, and 1-N screen shots. Also a short description. 

This should be a vanilla JS single page application (with Alpine being acceptable). The data comes from Netlify Database and Netlify Blobs. I'd want to use Blobs to for storing screen shots. I'd need Netlify Serverless functions to get sites, proxy blobs for images so they can be served. 

I also need an admin tool. This admin tool will be password protected (use an environment variable) and have a basic CRUD to let me edit portfolio items.

The portfolio page should pick a random one to highlight, but then let me see a list of items. Each item should also include a category, with categories being:

Games
Bots
Software
Sites

I don't want the same theme as my blog, but maybe you can spec something that makes use of the lighter green color. My blog is dark, I want this to be light. Before building, give me 3 different mocks. Each mock should include the home page, and a mock up of the detail page for one item. I don't care much about the design of the admin tool. 

Oh, when a portfolio item is selected, update the URL (using the History API) so it could be shared. On load, check for that and select that portfolio item.
