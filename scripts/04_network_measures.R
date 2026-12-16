# Step 4: network measures for the 90th Legislature co-filing networks.
#
# Follows the ICPSR 2025 Network Analysis I labs (Shugars):
#   Lesson 5  networkStats_igraph.Rmd       density, transitivity, assortativity, degree,
#                                           betweenness, eigenvector centrality
#   Lesson 8  network_structure_igraph.Rmd  components, largest component, coreness (k-cores)
#   Lesson 9  communityDetection_igraph.Rmd Louvain communities, compare() with NMI
#   Lesson 11 permutationTests_statnet.Rmd  CUG test (cug.test, conditioned on edges) and
#                                           QAP test (qaptest with gcor), using statnet as in
#                                           the lab; the same two tests are also written out
#                                           by hand with igraph as a second check
#
# The network is a one-mode projection of legislators x filings: two legislators are
# tied when they are named on the same bill or when the Legislature links their bills
# as duplicates or companions. Edge weight = number of such filings they share.
#
# Every member of the chamber(s) is a node, including members with no ties yet
# (an edge list alone would drop them -- isolates).
#
# Inputs:  data/processed/<date>/members.csv, ties.csv   (step 3)
# Outputs: data/processed/<date>/views.csv              one row per network view
#          data/processed/<date>/measures_by_member.csv  one row per member per view
#          data/processed/<date>/summary_by_view.csv     network-level statistics per view
#
# Run:  Rscript scripts/04_network_measures.R 2026-12-15

library(igraph)
# statnet is NOT attached: igraph and statnet share function names (degree, betweenness,
# components...), so loading both swaps one package's functions for the other's
# ("don't load at same time", course notes 18 June 2025). The Lesson 11 functions are
# called with their package names instead: sna::cug.test, sna::qaptest, sna::gcor, network::network.

args <- commandArgs(trailingOnly = TRUE)
date <- args[1]
project <- normalizePath(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(), value = TRUE))), ".."))
proc <- file.path(project, "data", "processed", date)

members <- read.csv(file.path(proc, "members.csv"), stringsAsFactors = FALSE)
ties    <- read.csv(file.path(proc, "ties.csv"), stringsAsFactors = FALSE)
promise <- read.csv(file.path(proc, "bill_promise.csv"), stringsAsFactors = FALSE)   # step 3b

# A tie "comes from a promise-matching bill" when its bill (same-bill ties) or either of its two
# bills (duplicate and companion ties) scores above 0% on one of Gina's policy areas.
matching <- promise$bill[promise$matches_promise == "Yes"]
ties$promise_match <- ties$bill_1 %in% matching | (ties$bill_2 != "" & ties$bill_2 %in% matching)

# Nodes are members who will serve in the 90th (in_network, set in step 3): this leaves
# out HD 93 (winner ruled ineligible) and SD 14 / SD 16 (members leaving for statewide office).
members <- members[members$in_network == "Yes", ]
stopifnot(!any(duplicated(members$member_code)), all(members$member_code != ""))

# Tie groups the dashboard can switch on and off
ties$group <- ifelse(ties$tie_type %in% c("Joint authors", "Coauthors"), "same_bill",
              ifelse(ties$tie_type == "Duplicate bills", "duplicate",
              ifelse(ties$tie_type == "Companion bills: Identical", "comp_identical",
              ifelse(ties$tie_type == "Companion bills: Very Similar", "comp_very_similar",
              ifelse(ties$tie_type == "Companion bills: Similar", "comp_similar", NA)))))
stopifnot(!any(is.na(ties$group)))

# ---- The network views -------------------------------------------------------
# House and Senate views use the ties inside that chamber; the both-chambers view
# can add the companion ties that cross between them.
# big_bills = FALSE leaves out the sign-on bills with BIG or more people named on them
# (in the 90th so far: SB 293 with 23 authors, SB 338 with 16, SB 294 with 10), which
# otherwise tie nearly every senator to every other.
BIG <- 10
# promise_only = TRUE keeps only ties that come from promise-matching bills.
views <- data.frame()
for (po in c(FALSE, TRUE)) {
  for (ch in c("House", "Senate")) {
    for (sb in c(TRUE, FALSE)) for (dup in c(TRUE, FALSE)) for (big in c(TRUE, FALSE)) {
      if (!sb && !dup) next
      if (!sb && !big) next          # the switch only matters when same-bill ties are on
      views <- rbind(views, data.frame(chamber = ch, same_bill = sb, big_bills = big, duplicate = dup, companions = "none", promise_only = po))
    }
  }
  for (sb in c(TRUE, FALSE)) for (dup in c(TRUE, FALSE)) for (big in c(TRUE, FALSE)) {
    for (comp in c("none", "identical", "identical_very_similar", "all")) {
      if (!sb && !dup && comp == "none") next
      if (!sb && !big) next
      views <- rbind(views, data.frame(chamber = "Both", same_bill = sb, big_bills = big, duplicate = dup, companions = comp, promise_only = po))
    }
  }
}
views$view_id <- sprintf("v%02d", seq_len(nrow(views)))

ties_for_view <- function(v) {
  groups <- c()
  if (v$same_bill) groups <- c(groups, "same_bill")
  if (v$duplicate) groups <- c(groups, "duplicate")
  if (v$companions %in% c("identical", "identical_very_similar", "all")) groups <- c(groups, "comp_identical")
  if (v$companions %in% c("identical_very_similar", "all")) groups <- c(groups, "comp_very_similar")
  if (v$companions == "all") groups <- c(groups, "comp_similar")
  keep <- ties$group %in% groups
  if (!v$big_bills) keep <- keep & !(ties$group == "same_bill" & !is.na(ties$people_on_bill) & ties$people_on_bill >= BIG)
  if (v$promise_only) keep <- keep & ties$promise_match
  if (v$chamber != "Both") keep <- keep & ties$chamber_scope == v$chamber
  ties[keep, ]
}

set.seed(20261215)
n_draws <- 1000
measures <- list()
summaries <- list()

for (i in seq_len(nrow(views))) {
  v <- views[i, ]
  nodes <- if (v$chamber == "Both") members else members[members$chamber == v$chamber, ]
  t <- ties_for_view(v)

  # Edge list with weights = number of shared filings for each pair
  if (nrow(t) > 0) {
    el <- aggregate(list(weight = rep(1, nrow(t))), by = list(from = t$member_a, to = t$member_b), FUN = sum)
  } else {
    el <- data.frame(from = character(0), to = character(0), weight = numeric(0))
  }
  G <- graph_from_data_frame(el, directed = FALSE,
                             vertices = data.frame(name = nodes$member_code, party = nodes$party))

  # party coded 1/2 for assortativity_nominal (Lesson 5)
  party_num <- ifelse(V(G)$party == "Democrat", 1, 2)

  # ---- node-level measures (Lessons 5 and 8)
  deg  <- degree(G)                                 # number of different partners
  str_ <- strength(G, weights = E(G)$weight)        # number of shared filings
  btw  <- betweenness(G, weights = NA)              # shortest paths through the member (ties unweighted)
  core <- coreness(G)
  comps <- components(G)
  lcc_id <- which.max(comps$csize)
  eig <- rep(0, vcount(G))
  if (gsize(G) > 0) {
    H <- induced_subgraph(G, V(G)[comps$membership == lcc_id])   # largest component (Lesson 8)
    eig[comps$membership == lcc_id] <- eigen_centrality(H, weights = E(H)$weight)$vector
  }
  # partners in the other party
  cross <- sapply(seq_len(vcount(G)), function(k) {
    nb <- neighbors(G, k)
    sum(V(G)$party[nb] != V(G)$party[k])
  })

  # ---- communities (Lesson 9): Louvain, compared with party using NMI
  if (gsize(G) > 0) {
    # Louvain is random (Lesson 9: "exact output will vary"), so run it 100 times and
    # keep the partition with the highest modularity
    cl <- NULL
    for (run in 1:100) {
      cl_run <- cluster_louvain(G, weights = E(G)$weight)
      if (is.null(cl) || modularity(cl_run) > modularity(cl)) cl <- cl_run
    }
    memb <- membership(cl)
    louv_mod <- modularity(G, memb, weights = E(G)$weight)
    party_mod <- modularity(G, party_num, weights = E(G)$weight)
    # NMI over members with at least one tie (isolates would each be their own community)
    tied <- deg > 0
    nmi <- compare(memb[tied], party_num[tied], method = "nmi")
    n_comm <- sum(table(memb[tied]) >= 2)
  } else {
    memb <- seq_len(vcount(G)); louv_mod <- NA; party_mod <- NA; nmi <- NA; n_comm <- 0
  }

  # ---- network-level statistics (Lesson 5)
  dens  <- edge_density(G)
  trans <- if (gsize(G) > 0) transitivity(G) else NA
  assort <- if (gsize(G) > 0) assortativity_nominal(G, party_num, directed = FALSE) else NA
  ends_party <- if (gsize(G) > 0) cbind(V(G)$party[ends(G, E(G), names = FALSE)[, 1]],
                                         V(G)$party[ends(G, E(G), names = FALSE)[, 2]]) else NULL
  share_cross <- if (gsize(G) > 0) mean(ends_party[, 1] != ends_party[, 2]) else NA
  # Plain-language yardstick: if the same number of ties were placed at random among these
  # members (the CUG null), the expected share crossing party lines is the share of all
  # possible member pairs that are one Democrat and one Republican: nD * nR / (n(n-1)/2).
  nD <- sum(V(G)$party == "Democrat"); nR <- sum(V(G)$party == "Republican"); nn <- vcount(G)
  expected_cross <- (nD * nR) / (nn * (nn - 1) / 2)

  # ---- Lesson 11 tests, with statnet as in the lab ------------------------------
  # CUG: is party assortativity higher than in random networks with the same members and
  # the same number of ties?  cug.test(..., cmode = "edges", mode = "graph")
  # QAP: correlation (gcor) between the tie matrix and a same-party matrix, compared with
  # the correlation after shuffling which member is which.  qaptest(list(...), gcor, g1=1, g2=2)
  cug_p <- NA; qap_r <- NA; qap_p <- NA; hand_cug_p <- NA; hand_qap_p <- NA
  if (gsize(G) > 1 && length(unique(party_num[deg > 0])) > 1) {
    A <- as.matrix(as_adjacency_matrix(G, sparse = FALSE)) > 0
    storage.mode(A) <- "numeric"
    net <- network::network(A, directed = FALSE)
    same_party <- outer(party_num, party_num, "==") * 1
    assort_stat <- function(dat, party) {
      # cug.test passes the observed network as a network object and the simulated ones
      # as arrays; sna's own converter turns either into an n x n matrix
      m <- sna::as.sociomatrix.sna(dat)
      if (length(dim(m)) == 3) m <- m[1, , ]
      g <- graph_from_adjacency_matrix(m, mode = "max")
      assortativity_nominal(g, party, directed = FALSE)
    }
    ct <- sna::cug.test(net, assort_stat, cmode = "edges", mode = "graph", reps = n_draws,
                   FUN.args = list(party = party_num))
    # Pr(X >= observed), computed from cug.test's own draws. In small networks many draws
    # equal the observed value exactly, so ties are counted with a 1e-9 allowance for rounding,
    # and draws where the statistic is undefined (NaN) are skipped.
    cug_p <- mean(ct$rep.stat >= ct$obs.stat - 1e-9, na.rm = TRUE)
    qt <- sna::qaptest(list(net, same_party), sna::gcor, g1 = 1, g2 = 2, reps = n_draws)
    qap_r <- qt$testval
    qap_p <- mean(qt$dist >= qt$testval - 1e-9)           # Pr(X >= observed), same allowance

    # second check inside R: the same two tests written out by hand with igraph
    null_vals <- replicate(n_draws, {
      R <- sample_gnm(vcount(G), gsize(G), directed = FALSE)
      assortativity_nominal(R, party_num, directed = FALSE)
    })
    hand_cug_p <- mean(null_vals >= assort - 1e-9, na.rm = TRUE)
    up <- upper.tri(A)
    null_r <- replicate(n_draws, {
      p <- sample(party_num)
      cor(as.numeric(A[up]), as.numeric(outer(p, p, "==")[up]))
    })
    hand_qap_p <- mean(null_r >= qap_r - 1e-9)
    stopifnot(abs(qap_r - cor(as.numeric(A[up]), as.numeric(same_party[up]))) < 1e-9)
  }

  measures[[i]] <- data.frame(
    view_id = v$view_id, member_code = V(G)$name,
    degree = deg, strength = str_, betweenness = btw, eigenvector_largest_group = round(eig, 6),
    coreness = core, component = comps$membership, component_size = comps$csize[comps$membership],
    in_largest_group = comps$membership == lcc_id & gsize(G) > 0,
    community = memb, cross_party_partners = cross)

  summaries[[i]] <- data.frame(
    view_id = v$view_id, members = vcount(G), members_with_ties = sum(deg > 0),
    pairs_tied = gsize(G), shared_filings = sum(E(G)$weight),
    density = dens, transitivity = trans,
    groups_of_2_plus = sum(comps$csize >= 2), largest_group = if (gsize(G) > 0) max(comps$csize) else 0,
    party_assortativity = assort, share_ties_cross_party = share_cross,
    expected_cross_share_if_random = expected_cross,
    louvain_communities_2_plus = n_comm, louvain_modularity = louv_mod,
    party_split_modularity = party_mod, nmi_louvain_vs_party = nmi,
    cug_p_assortativity = cug_p, qap_correlation_same_party = qap_r, qap_p = qap_p,
    hand_cug_p = hand_cug_p, hand_qap_p = hand_qap_p,
    permutation_draws = n_draws)
}

write.csv(views, file.path(proc, "views.csv"), row.names = FALSE)
write.csv(do.call(rbind, measures), file.path(proc, "measures_by_member.csv"), row.names = FALSE)
write.csv(do.call(rbind, summaries), file.path(proc, "summary_by_view.csv"), row.names = FALSE)
cat("views:", nrow(views), "\n")
print(merge(views, do.call(rbind, summaries))[, c("view_id", "chamber", "promise_only", "same_bill", "big_bills", "duplicate", "companions",
      "members_with_ties", "pairs_tied", "party_assortativity", "share_ties_cross_party", "cug_p_assortativity", "hand_cug_p", "qap_p", "hand_qap_p")])
