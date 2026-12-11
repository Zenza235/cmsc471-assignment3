# cmsc471-assignment3

An implementation of a Principal Component Analysis on 2026 general election data for a few states sourced from [OpenElections](https://github.com/openelections). The data is cleaned and parsed construct linear combinations of the initial data. On the steps of completing the PCA's we referenced from a few areas including mainly the [D3 documentation](https://devdocs.io/d3~5/d3-request#json), [Numeric js](https://ccc-js.github.io/numeric2/documentation.html) documentation, [geeks for geeks PCA](https://www.geeksforgeeks.org/data-analysis/principal-component-analysis-pca/), and some [papers](https://builtin.com/data-science/step-step-explanation-principal-component-analysis) on the topic.

We then implemented a before and after of the data to show the contrast. The PCA projects three dimensional data into two dimensions showcasing that with some dimensional reduction the constraints a choropleth graph can have when showing a numeric amount of data to a viewer.

We created three visualizations including the choropleth map, a scatter plot and a scatterplot with mapped PCA values to show the magnitude of votes via population density or number of voters per county.

To make it more interactive we implemented a scrolling type setup for the viewer to read and watch the visualizations change at the same time. Additionally after scrolling through the text, the user them has the ability to click through other states and see their transformations as well. 

The thought was to implement a balance between Author-driven storytelling at the start of the webpage while the idea is being explored and by the end leading into a Reader-driven implementation for the audience to get a better understanding on their terms with different states data.

The code features three async functions — `getData`, `loadState`, and `init` — primarily for data loading. loadState awaits `getData(stateCode)` so that both chart instances (#vis for scroll, #vis2 for click) are constructed only after the CSV has been fetched, cleaned, and reduced via the PCA. The two visualizations share the same loaded dataset but maintain independent view states through a shared `currentVis = { scroll, click }` object; each has its own `update(view)` method. init awaits loadState so navigation isn't usable until the first state has rendered. While `async` and `await` do not pause the main thread like for the PCA, it instead runs synchronously inside getData. This choice was to avoid lag or missing data for these larger datasets.

More on the implementation on our [Assignment description](<cmsc471-assignment3/Assignment 3 Description.pdf>).
